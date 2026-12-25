// The song's palette and title face, from its tags, its class and its seed (docs/SHOW-LANGUAGE.md section 7: "the
// palette, the laser formations and the wall's programmes come from the song's tags and its seed"). The six sheets
// gave the structure, never the colours: a family is a way of pairing hues (one warm axis, a cool frame against a
// warm lead, two-tone electric), each family has several colourways, and the seed picks a colourway and moves its
// hues a few degrees, so a new ballad is warm without being Someone Like You's amber.
import type { Cls, Slot } from "./types.ts";
import { chance, hashKey, pick } from "./rng.ts";

export type Family = "candle" | "night-candle" | "dream" | "hot" | "sand" | "uv" | "blood";
export const FAMILIES: Family[] = ["candle", "night-candle", "dream", "hot", "sand", "uv", "blood"];

/** A colourway: five hues of one world (the key, its partner and three more the looks pair from) and the night's,
 *  the dark passages' deep colour. */
interface Way { hues: number[]; night: number }

/** Each family's colourways; the first of each is the target sheet it was distilled from (the provenance), the
 *  others are the variety. No saturated amber or gold anywhere (GOLD, below): dimmed in the haze they read as brown
 *  (the owner on the first showcase, 2026-11-09: Amaranth's "#ff9233", an amber at hue 28 and six tenths light; and at
 *  step 3 the same day, "that gold/brown is not a good colour in general"), so a warm hue in the gold band is drawn as
 *  a cream or peach tint, and the warm families carry their colour in coral and rose instead. */
const WAYS: Record<Family, { from: string; ways: Way[] }> = {
  // one warm axis (Someone Like You: candlelight; peach and cream tints with coral and rose, no cold hue anywhere)
  candle: { from: "someone-like-you", ways: [{ hues: [30, 8, 40, 350, 22], night: 6 }, { hues: [24, 356, 36, 14, 44], night: 2 }, { hues: [36, 12, 26, 344, 48], night: 8 }] },
  // a cool frame against a warm lead (Losing My Religion: indigo and steel against candle cream and straw)
  "night-candle": { from: "losing-my-religion", ways: [{ hues: [242, 38, 222, 262, 46], night: 245 }, { hues: [190, 32, 205, 172, 44], night: 210 }, { hues: [266, 44, 250, 284, 34], night: 262 }] },
  // cool and dreamy (Children: deep blue, lilac, aqua, rose)
  dream: { from: "children", ways: [{ hues: [230, 264, 192, 320, 205], night: 232 }, { hues: [186, 236, 320, 160, 268], night: 222 }, { hues: [262, 205, 160, 300, 230], night: 250 }] },
  // hot and bright (Sk8er Boi: hot pink, violet, ice)
  hot: { from: "sk8er-boi", ways: [{ hues: [330, 278, 196, 350, 300], night: 236 }, { hues: [356, 205, 320, 270, 190], night: 238 }, { hues: [312, 190, 270, 340, 210], night: 250 }] },
  // warm electronic against ice (Sandstorm: pale sand and coral against ice and cyan)
  sand: { from: "sandstorm", ways: [{ hues: [33, 192, 12, 205, 44], night: 234 }, { hues: [26, 205, 6, 180, 38], night: 228 }, { hues: [40, 178, 16, 200, 30], night: 240 }] },
  // electric two-tone (Becoming Insane: UV and cyan, magenta, acid green)
  uv: { from: "becoming-insane", ways: [{ hues: [267, 193, 325, 115, 235], night: 232 }, { hues: [235, 104, 316, 190, 280], night: 245 }, { hues: [284, 186, 330, 150, 210], night: 240 }] },
  // dark and heavy (Becoming Insane's anti-drop: blood red against ice and violet, no gold)
  blood: { from: "becoming-insane", ways: [{ hues: [356, 205, 275, 12, 230], night: 232 }, { hues: [348, 190, 300, 8, 220], night: 238 }, { hues: [6, 215, 330, 268, 195], night: 228 }] },
};

/** The gold band (degrees): amber, gold and yellow. A hue in it is drawn no darker than GOLD_LIGHT, a cream or peach
 *  tint that reads as warm light when dimmed, never as brown or olive. */
export const GOLD: [number, number] = [20, 70];
export const GOLD_LIGHT = 0.82;
export const inGold = (h: number): boolean => { h = ((h % 360) + 360) % 360; return h >= GOLD[0] && h <= GOLD[1]; };

/** How light a hue sits: the warm hues light (a saturated amber or gold dimmed in the haze reads as brown), the deep
 *  blues a little lighter than half (pure blue at half light is dark in the haze), the reds and magentas full. */
export function lightOf(h: number): number {
  h = ((h % 360) + 360) % 360;
  if (inGold(h)) return GOLD_LIGHT;
  const at: [number, number][] = [[0, 0.55], [15, 0.6], [30, 0.72], [60, 0.72], [80, 0.62], [110, 0.56], [170, 0.56], [200, 0.58], [240, 0.62], [280, 0.63], [320, 0.58], [345, 0.55], [360, 0.55]];
  for (let i = 1; i < at.length; i++) if (h <= at[i][0]) { const [h0, l0] = at[i - 1], [h1, l1] = at[i]; return Math.round((l0 + ((h - h0) / (h1 - h0)) * (l1 - l0)) * 1000) / 1000; }
  return 0.55;
}

/** The scores the tagger gives most songs (the median of each tag over the twelve analysed songs, 2026-11-09): it
 *  scores every song a little pop (0.31), a ballad (0.25) and alternative rock (0.25), so a tag says something about a
 *  song only where the song scores it above the typical. Read that way, Children reads as dreamy rather than
 *  psytrance, Sandstorm as dance music rather than psytrance, and the ballad's score stops warming every song. */
export const TYPICAL: Record<string, number> = {
  "energetic, intense, powerful music": 0.1, "aggressive, heavy, brutal music": 0.029, "moderate energy music": 0.053, "calm, quiet, gentle music": -0.02,
  "fast tempo music": 0.155, "medium tempo music": 0.122, "slow tempo music": 0.027, "very fast, frantic music": 0.045,
  "angry, furious music": 0.125, "melancholic, sad music": -0.002, "euphoric, uplifting, joyful music": 0.038, "dreamy, atmospheric, ambient music": -0.082,
  "dark, menacing, ominous music": -0.03, "tense, anxious, suspenseful music": -0.061, "electronic synthesizers": 0.2, "dense, wall-of-sound arrangement": 0.129,
  "orchestral strings": 0.077, "distorted electric guitars": -0.082, "acoustic instruments": -0.001, "sparse, minimal arrangement": 0.044,
  "thrash metal": 0.123, "alternative rock": 0.245, "heavy metal": 0.145, "pop": 0.306, "ballad": 0.248, "folk rock": 0.165,
  "psytrance, psychedelic trance": 0.08, "electronic dance music": -0.05,
  // the tagger's two genres added 2026-11-10 (analysis character stage version 2), their medians over the twelve
  "hip-hop, rap": 0.14, "funk, disco": 0.126,
};

/** How far a song stands out on each tag: its score over the typical, never below zero. */
export function standout(tags: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [t, s] of Object.entries(tags)) if (Number.isFinite(s)) { const d = s - (TYPICAL[t] ?? 0); if (d > 0) out[t] = d; }
  return out;
}

/** What each tag's standing out says about the family (tags not listed say nothing). Fitted by eye on the twelve
 *  analysed songs (2026-11-09, step 3: "fix the table wherever it reads a song wrongly"): the six target songs read as
 *  their sheets' families, One and Amaranth as blood, In Da Club as hot, Get Lucky as sand, Once Upon a Time and the
 *  Vagrant Story opening as dream. Since the tagger's hip-hop and disco tags (2026-11-10) In Da Club is hot and Get
 *  Lucky sand by their own genre (they were by a hair: hot 0.12 over sand 0.10, sand 0.15 over dream 0.09). */
const TAG_FAMILY: Record<string, Partial<Record<Family, number>>> = {
  "ballad": { candle: 2.0 },
  "melancholic, sad music": { candle: 1.0, dream: 0.6 },
  "pop": { candle: 0.5, hot: 0.4 },
  "acoustic instruments": { candle: 1.0, "night-candle": 0.3 },
  "calm, quiet, gentle music": { candle: 0.5, dream: 1.0 },
  "folk rock": { "night-candle": 1.2 },
  "sparse, minimal arrangement": { "night-candle": 0.5, dream: 0.4 },
  "orchestral strings": { "night-candle": 0.8 },
  "tense, anxious, suspenseful music": { "night-candle": 0.5, uv: 0.3 },
  "alternative rock": { "night-candle": 0.3, hot: 0.8 },
  "dreamy, atmospheric, ambient music": { dream: 2.0 },
  "electronic dance music": { sand: 0.8, dream: 0.3 },
  "electronic synthesizers": { dream: 0.3, uv: 0.8 },
  "euphoric, uplifting, joyful music": { sand: 1.2, hot: 0.3 },
  "energetic, intense, powerful music": { sand: 0.8, hot: 0.8 },
  "moderate energy music": { sand: 0.6 },
  "very fast, frantic music": { sand: 0.3, uv: 0.6 },
  "psytrance, psychedelic trance": { uv: 1.2 },
  "angry, furious music": { hot: 0.8 },
  "thrash metal": { blood: 1.0, uv: 0.4 },
  "heavy metal": { blood: 1.0 },
  "aggressive, heavy, brutal music": { blood: 0.6, hot: 0.4 },
  "distorted electric guitars": { blood: 0.6, hot: 0.4 },
  "dark, menacing, ominous music": { blood: 0.5 },
  // hip-hop is the hot family's (hot pink and violet against ice), disco the sand's (coral and cream against ice and
  // cyan, the warm club light without the gold)
  "hip-hop, rap": { hot: 1.0, uv: 0.3 },
  "funk, disco": { sand: 1.0, hot: 0.3 },
};

/** Tags that say more together than apart, weighed on the lesser of the two standing out: synthesizers over distorted
 *  guitars are electronic rock, the electric family's (as Becoming Insane's guitars over its psytrance). Celldweller's
 *  Blackstar, 2026-11-11, stands out on both (0.13 and 0.13; Sandstorm 0.03 on the guitars, Amaranth 0.05 on the
 *  synthesizers). */
const TOGETHER: { tags: [string, string]; family: Partial<Record<Family, number>> }[] = [
  { tags: ["electronic synthesizers", "distorted electric guitars"], family: { uv: 2.5 } },
];

/** A family a song is not, where a tag stands out by VETO or more: distorted guitars make a song rock, and the club's
 *  warm sand (Sandstorm's dance music, Get Lucky's disco) is no rock song's. The owner on Celldweller's Blackstar,
 *  2026-11-11: "the color palette wasn't great, since its not a disco song" (the tagger heard funk and disco first, by a
 *  hair over pop and alternative rock, and its dance music and euphoria weighed sand too: sand 0.71, hot 0.32). Sk8er
 *  Boi, Amaranth and One stand out on the guitars too, and none of them is sand; Sandstorm's 0.03 is under it. */
const VETO: Partial<Record<Family, string[]>> = { sand: ["distorted electric guitars"] };
const VETO_AT = 0.06;

/** The club's warm colours (degrees): orange-coral, peach, sand, cream and pale lemon, the sand family's and the rest
 *  of the gold band (the red-orange under it is the blood family's too). A drawn palette of a song the sand is vetoed
 *  for wears no colour in it, not even a white cast from it (the owner on Blackstar, above). */
export const CLUB: [number, number] = [14, 70];
/** The wheel a vetoed family takes out of a drawn palette. */
const VETO_BAND: Partial<Record<Family, [number, number]>> = { sand: CLUB };

/** The tags read as families: each family's weight (how far the song stands out on each tag, times the table, and the
 *  tags that say more together), and the families the tags rule out. */
export function familyRead(tags: Record<string, number>): { scores: Record<Family, number>; vetoed: Family[] } {
  const scores = Object.fromEntries(FAMILIES.map((f) => [f, 0])) as Record<Family, number>;
  const d = standout(tags);
  for (const [tag, s] of Object.entries(d)) for (const [f, w] of Object.entries(TAG_FAMILY[tag] ?? {})) scores[f as Family] += s * (w as number);
  for (const t of TOGETHER) { const s = Math.min(d[t.tags[0]] ?? 0, d[t.tags[1]] ?? 0); for (const [f, w] of Object.entries(t.family)) scores[f as Family] += s * (w as number); }
  const vetoed = FAMILIES.filter((f) => (VETO[f] ?? []).some((t) => (d[t] ?? 0) >= VETO_AT));
  return { scores, vetoed };
}

/** The family the tags weigh most, on how far the song stands out on each. */
export function familyFor(tags: Record<string, number>): { family: Family; scores: Record<Family, number> } {
  const { scores, vetoed } = familyRead(tags);
  const out = (f: Family) => vetoed.includes(f);
  let family: Family = "dream";
  for (const f of FAMILIES) if (!out(f) && (out(family) || scores[f] > scores[family] + 1e-9)) family = f;
  return { family, scores };
}

function hsl(h: number, l: number, s = 1): string {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return "#" + [r, g, b].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, "0")).join("");
}

/** How many colour pairings a song wears across its looks: one axis (still, slow: the same two hues everywhere), a
 *  few (by the section's family of function), or many (every look its own pair, as Children and Becoming Insane wore). */
export type Variety = "axis" | "few" | "many";

export interface SongPalette {
  /** the preset family where the palette is one (the tours, the re-expressions of the target shows); a drawn palette
   *  (the generated shows') has none */
  family?: Family;
  way?: number;
  /** how the seed drew it, where it was drawn */
  drawn?: Drawn;
  /** the sheet's stamp: the family and its colourway ("uv 1"), or the drawn palette's scheme, style and key */
  name: string;
  variety: Variety;
  /** the song's hues as colours, the key first */
  hues: string[];
  base: Record<Slot, string>;
  /** the slots a look wears: two hues and white (primary, secondary; the accent a lighter tint of the primary), the
   *  same look id always the same colours */
  scene(lookId: string, group: string): Record<Slot, string>;
}

/** Pairs of the song's five hues a look may wear, key first. */
const PAIRS: [number, number][] = [[0, 1], [1, 0], [0, 2], [2, 0], [1, 2], [3, 1], [0, 3], [4, 0], [2, 4], [3, 0], [1, 4], [4, 2]];
const GROUP_PAIR: Record<string, [number, number]> = { low: [0, 2], mid: [0, 1], high: [1, 0], turn: [2, 1] };

/** The least hue gap (degrees) between a look's two colours in a lively palette (the generated shows'): the owner on the
 *  first generated Sk8er Boi, 2026-11-09, "a little boring", where one seed wore a pink and a violet fifty degrees apart
 *  on every look and others paired a pink with a magenta. */
export const LIVELY_GAP = 70;

/** The palette the generated shows wear (planner/src/rules): lively, and drawn by the seed (below). The tours and the
 *  re-expressions of the target shows keep the families, so the colours the owner judged there hold. */
export const GENERATED: PaletteForce = { lively: true, seeded: true };

/** What a caller may fix: a family and its colourway (a showcase the owner picked a palette for), a lively palette
 *  (every look of the busy classes its own pair, LIVELY_GAP apart), and a drawn one (`seeded`, the generated shows'). A
 *  family named wins over `seeded`. */
export interface PaletteForce { family?: Family; way?: number; lively?: boolean; seeded?: boolean }

/** The song's palette. Drawn by the seed where `seeded` (drawPalette, below); otherwise a family: the family from the
 *  tags (a still or slow song never leaves its family's axis), the colourway and a few degrees of hue from the seed,
 *  the variety from the class (the mid class and up give every look its own pair; a fast electronic song may keep one
 *  idea, as Sandstorm did). */
export function songPalette(tags: Record<string, number>, cls: Cls, seed: number, force?: PaletteForce): SongPalette {
  if (force?.seeded && !force.family) {
    const d = drawPalette(tags, cls, seed);
    if (d) return drawnPalette(d, cls, seed);
  }
  const family = force?.family ?? familyFor(tags).family;
  const { ways } = WAYS[family];
  const way = force?.way !== undefined ? force.way % ways.length : hashKey(seed, "palette:way") % ways.length;
  const w = ways[way];
  const jitter = (key: string) => Math.round((chance(seed, `palette:${key}`) - 0.5) * 12);
  const deg = w.hues.map((h, i) => h + jitter(`h${i}`));
  const hues = deg.map((h) => hsl(h, lightOf(h)));
  const tint = (h: number) => hsl(h, Math.min(0.86, lightOf(h) + 0.14));
  const nightDeg = w.night + jitter("n");
  const night = inGold(nightDeg) || family === "candle" ? hsl(nightDeg, lightOf(nightDeg)) : hsl(nightDeg, 0.55);
  const still = cls === "still" || cls === "slow";
  // (a lively palette, the generated shows': the busy classes never keep one pair for the whole song)
  const variety = (still ? "axis" : cls === "fast" && !force?.lively && chance(seed, "palette:variety") < 0.35 ? "axis" : "many") as Variety;
  const gap = (a: number, b: number) => hueGap(deg[a], deg[b]);
  /** a pair from the list at index i, the first from there whose hues stand LIVELY_GAP apart where the palette is lively */
  const pairAt = (i: number): [number, number] => {
    if (!force?.lively) return PAIRS[i % PAIRS.length];
    for (let t = 0; t < PAIRS.length; t++) { const p = PAIRS[(i + t) % PAIRS.length]; if (gap(p[0], p[1]) >= LIVELY_GAP) return p; }
    return PAIRS[i % PAIRS.length];
  };
  const slots = (a: number, b: number): Record<Slot, string> => ({ primary: hues[a], secondary: hues[b], accent: tint(deg[a]), white: "#ffffff", warm: "#fff0d8", night });
  return {
    family, way, name: `${family} ${way}`, variety, hues, base: slots(0, 1),
    scene(lookId: string, group: string) {
      const [a, b] = variety === "axis" ? [0, 1] : variety === "few" ? (GROUP_PAIR[group] ?? [0, 1]) : pairAt(hashKey(seed, `palette:look:${lookId}`) % PAIRS.length);
      return slots(a, b);
    },
  };
}

const norm = (h: number): number => ((h % 360) + 360) % 360;
/** The circular distance of two hues (degrees). */
export function hueGap(a: number, b: number): number { const d = Math.abs(norm(a) - norm(b)); return Math.min(d, 360 - d); }
/** A hue inside a band [from, to] of the wheel (a band may wrap through 0). */
export const inBand = (h: number, [a, b]: [number, number]): boolean => { h = norm(h); return a <= b ? h >= a && h <= b : h >= a || h <= b; };

// ---------------------------------------------------------------------------------------------------------------------
// The drawn palette (the generated shows', 2026-11-11). The owner on the seven families' swatches: "these color
// palettes all look pretty similar" (every hue full colour at much the same lightness; six of the seven shared a cyan or
// blue and five a pink or magenta), and proposed that the seed decide the colours, with looser rules avoiding certain
// combinations. The seed draws a key hue anywhere on the wheel, the tags tilting the odds toward their families'
// regions; a harmony scheme, the class shifting the odds (the quiet classes fewer hues, the busy more); and a style of
// lightness: full colour, full mixed with pale tints, or white-led with one accent. The owner's standing rules hold
// (no saturated gold, a look's two hues LIVELY_GAP apart, the quiet classes on one axis), and the avoid rules (AVOID)
// are checked on every draw: a draw that breaks one is drawn again.
// ---------------------------------------------------------------------------------------------------------------------

export type Scheme = "mono" | "analogous" | "complementary" | "split" | "triadic" | "tetradic";
export const SCHEMES: Scheme[] = ["mono", "analogous", "complementary", "split", "triadic", "tetradic"];
export type Style = "full" | "tints" | "white";
export const STYLES: Style[] = ["full", "tints", "white"];
/** How light an ink is drawn: full colour, a pale tint, or a white with the hue's cast. */
export type Tier = "full" | "tint" | "white";

/** How the seed drew a palette: the key, the scheme, the style, the five inks (degrees and tiers, key first), the
 *  night's hue, and the draw it took (a draw breaking an avoid rule is drawn again). */
export interface Drawn { key: number; scheme: Scheme; style: Style; degs: number[]; tiers: Tier[]; night: number; attempt: number }

/** Where each family's key leans on the wheel: [centre, spread (degrees), weight]. The tags weigh the families as for
 *  the presets (familyRead); a drawn key falls in the leading families' regions most often and anywhere else sometimes.
 *  Ballads warm (candle: peach, coral, rose, cream), folk and strings a cool frame (night-candle: indigo, steel, lilac,
 *  the cream lead), dreamy and calm music cool (dream), hip-hop and alternative rock hot pink and violet (hot), disco
 *  and dance music warm against ice (sand: the ice from the scheme), electronic music electric (uv: violet, cyan,
 *  magenta, acid green), metal red (blood). */
const ZONES: Record<Family, [number, number, number][]> = {
  candle: [[30, 12, 1], [12, 8, 0.7], [350, 10, 0.6], [44, 8, 0.4]],
  "night-candle": [[240, 14, 1], [200, 10, 0.5], [266, 10, 0.4], [40, 8, 0.4]],
  dream: [[230, 14, 1], [262, 10, 0.7], [186, 10, 0.6], [320, 10, 0.3]],
  hot: [[330, 12, 1], [278, 12, 0.6], [354, 8, 0.4], [310, 8, 0.4]],
  sand: [[32, 10, 1], [14, 8, 0.7], [42, 8, 0.4]],
  uv: [[272, 14, 1], [190, 10, 0.7], [318, 10, 0.6], [120, 14, 0.5], [235, 10, 0.4]],
  blood: [[357, 10, 1], [347, 8, 0.5], [8, 6, 0.4]],
};
/** How much of the key's odds the tags hold at most (the rest is the whole wheel), reached where the families' weights
 *  sum to TILT_FULL or more: half, the owner on the drawn palettes, 2026-11-11, "the rules are less important when
 *  we're not locked in to a specific palette per ... genre". */
export const TILT = 0.5;
const TILT_FULL = 0.4;

/** The schemes' odds by class: the quiet classes wear one axis (the key and its partner, inks 0 and 1), so a mono or
 *  analogous pair most often; the busy classes give every look its own pair, so more hues. */
const SCHEME_ODDS: Record<Cls, Record<Scheme, number>> = {
  still: { mono: 3, analogous: 3.5, complementary: 2.5, split: 1, triadic: 0, tetradic: 0 },
  slow: { mono: 2, analogous: 3, complementary: 3, split: 1.5, triadic: 0.5, tetradic: 0 },
  mid: { mono: 0.6, analogous: 1.5, complementary: 2.5, split: 2.5, triadic: 2, tetradic: 1 },
  fast: { mono: 0.4, analogous: 1.2, complementary: 2, split: 2.4, triadic: 2.4, tetradic: 1.6 },
  frantic: { mono: 0.3, analogous: 0.8, complementary: 1.7, split: 2.4, triadic: 2.6, tetradic: 2.2 },
};
/** How the families lean the schemes (by their share of the tags' weight): the candle one warm axis, the night-candle
 *  and the sand a warm lead against a cool frame, the electric family many hues, metal red against ice or white. */
const FAMILY_SCHEME: Record<Family, Partial<Record<Scheme, number>>> = {
  candle: { mono: 1.6, analogous: 2, complementary: 0.7, split: 0.6, triadic: 0.3, tetradic: 0.2 },
  "night-candle": { complementary: 2.2, split: 1.4, analogous: 0.6, triadic: 0.6 },
  dream: { analogous: 1.8, split: 1.3, complementary: 0.8, tetradic: 0.6 },
  hot: { split: 1.5, complementary: 1.3, triadic: 1.2, analogous: 0.7 },
  sand: { complementary: 2.2, split: 1.6, analogous: 0.5, triadic: 0.6, tetradic: 0.5 },
  uv: { triadic: 1.6, tetradic: 1.6, split: 1.2, analogous: 0.6, mono: 0.5 },
  blood: { mono: 1.5, complementary: 1.5, split: 1.4, triadic: 0.6, tetradic: 0.5 },
};
/** The styles' odds by class: the quiet classes paler, the busy fuller. */
const STYLE_ODDS: Record<Cls, Record<Style, number>> = {
  still: { full: 2.5, tints: 4.5, white: 3 },
  slow: { full: 3, tints: 4, white: 3 },
  mid: { full: 4.5, tints: 4, white: 1.5 },
  fast: { full: 5.5, tints: 3.3, white: 1.2 },
  frantic: { full: 6, tints: 3, white: 1 },
};
const FAMILY_STYLE: Record<Family, Partial<Record<Style, number>>> = {
  candle: { full: 0.5, tints: 1.8, white: 1.4 },
  "night-candle": { tints: 1.3 },
  dream: { full: 0.8, tints: 1.5 },
  hot: { full: 1.3, white: 0.8 },
  sand: { tints: 1.4 },
  uv: { full: 1.5, white: 0.6 },
  blood: { full: 1.3, tints: 0.6, white: 1.3 },
};

/** Each scheme's five inks: [offset from the key (degrees, mirrored by the seed), tier], the key first and its partner
 *  second (the quiet classes' axis). `alt` picks a scheme's other shape (the tetradic's rectangle or square). */
function inksOf(scheme: Scheme, alt: boolean): [number, Tier][] {
  switch (scheme) {
    case "mono": return [[0, "full"], [0, "white"], [0, "tint"], [0, "full"], [0, "white"]];
    case "analogous": return [[0, "full"], [36, "full"], [-36, "full"], [72, "tint"], [-72, "tint"]];
    case "complementary": return [[0, "full"], [180, "full"], [0, "tint"], [180, "tint"], [28, "full"]];
    case "split": return [[0, "full"], [150, "full"], [210, "full"], [0, "tint"], [150, "tint"]];
    case "triadic": return [[0, "full"], [120, "full"], [240, "full"], [0, "tint"], [120, "tint"]];
    case "tetradic": return alt ? [[0, "full"], [180, "full"], [60, "full"], [240, "full"], [0, "tint"]] : [[0, "full"], [180, "full"], [90, "full"], [270, "full"], [0, "tint"]];
  }
}

/** The olive band (degrees): yellow-green, which reads as olive drawn dim; drawn no darker than OLIVE_LIGHT. */
export const OLIVE: [number, number] = [70, 105];
export const OLIVE_LIGHT = 0.64;
export const inOlive = (h: number): boolean => inBand(h, OLIVE);
/** A drawn ink near the gold or the olive band counts as in it (two degrees wide: a colour drawn at a band's edge reads
 *  back from its hex a little either side, and its accent with it). */
const EDGE = 2;
const nearGold = (h: number): boolean => inBand(h, [GOLD[0] - EDGE, GOLD[1] + EDGE]);
const nearOlive = (h: number): boolean => inBand(h, [OLIVE[0] - EDGE, OLIVE[1] + EDGE]);
/** A tint's and a white's lightness, and the night's. */
const TINT: [number, number] = [0.8, 0.86];
export const WHITE_LIGHT = 0.93;
export const NIGHT_LIGHT = 0.46;
/** Where the night may sit: deep blue to violet, or a deep red (the candle's night), never a brown or an olive. */
export const NIGHT_BANDS: [number, number][] = [[205, 295], [348, 6]];

/** An ink's lightness: full colour as lightOf (the gold band a cream or peach tint, the olive band no darker than
 *  OLIVE_LIGHT), a tint lighter (the gold band's its full colour, already a tint), a white the lightest. */
export function inkLight(h: number, tier: Tier): number {
  if (tier === "white") return WHITE_LIGHT;
  // (the gold band's full colour is already a tint: its tint is the same colour)
  if (nearGold(h)) return GOLD_LIGHT;
  if (tier === "tint") return Math.min(TINT[1], Math.max(TINT[0], lightOf(h) + 0.2));
  return nearOlive(h) ? Math.max(lightOf(h), OLIVE_LIGHT) : lightOf(h);
}
export const inkHex = (h: number, tier: Tier): string => hsl(h, inkLight(h, tier));

/** A colour in OKLab (for telling two colours apart and for the palette's lightness spread). */
export function oklab(hex: string): [number, number, number] {
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export const deltaE = (a: string, b: string): number => { const [p, q] = [oklab(a), oklab(b)]; return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };

/** The avoid rules' thresholds: two colours of a palette are told apart by MIN_DE in OKLab at least, and two hues of one
 *  tier by MIN_GAP degrees; a palette has contrast where its hues spread SPREAD_GAP degrees or its lightness SPREAD_L. */
export const MIN_DE = 0.06;
export const MIN_GAP = 24;
export const SPREAD_GAP = 60;
export const SPREAD_L = 0.15;
/** Red and green, which may not stand together at one weight (one tier). */
export const RED: [number, number] = [345, 15];
export const GREEN: [number, number] = [85, 155];

/** Two inks a lively look may pair: two different colours, at least one of them a hue, LIVELY_GAP apart unless one is
 *  a white (a white is not a hue: the mono and white-led palettes pair the key with whites). */
function pairable(d: Pick<Drawn, "degs" | "tiers">, hexes: string[], a: number, b: number): boolean {
  if (hexes[a] === hexes[b]) return false;
  const [ta, tb] = [d.tiers[a], d.tiers[b]];
  if (ta === "white" && tb === "white") return false;
  return ta === "white" || tb === "white" || hueGap(d.degs[a], d.degs[b]) >= LIVELY_GAP;
}

/** The avoid rules a drawn palette breaks (none for a palette that may be worn), checked on every draw and by the
 *  tests across thousands of seeds:
 *  - gold: no saturated amber, gold or brown (the owner, 2026-11-09: "that gold/brown is not a good colour in general");
 *  - olive: no olive or yellow-green drawn dim;
 *  - apart: no two colours so close they can't be told apart;
 *  - red-green: no red and green at one weight;
 *  - contrast: no palette without some spread of hue or of lightness;
 *  - night: the night deep (blue to violet, or a deep red), never brown;
 *  - veto: none of a ruled-out family's colours (the club's warm sand for a rock song: the owner on Blackstar);
 *  - lively: a busy song's looks find three pairs at least LIVELY_GAP apart (never one pair all song); a quiet song's
 *    axis is two colours. */
export function avoids(d: Drawn, cls: Cls, vetoed: Family[] = []): string[] {
  const out: string[] = [];
  const hexes = d.degs.map((h, i) => inkHex(h, d.tiers[i]));
  d.degs.forEach((h, i) => {
    const l = inkLight(h, d.tiers[i]);
    if (nearGold(h) && l < GOLD_LIGHT) out.push(`gold: ink ${i}`);
    if (nearOlive(h) && l < OLIVE_LIGHT) out.push(`olive: ink ${i}`);
    for (const f of vetoed) { const band = VETO_BAND[f]; if (band && inBand(h, band)) out.push(`veto: ink ${i} in the ${f} family's colours`); }
  });
  for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) {
    if (hexes[i] === hexes[j]) continue;
    const [ti, tj] = [d.tiers[i], d.tiers[j]];
    if (ti === "white" && tj === "white") continue;
    if (deltaE(hexes[i], hexes[j]) < MIN_DE) out.push(`apart: inks ${i} and ${j}`);
    else if (ti === tj && hueGap(d.degs[i], d.degs[j]) < MIN_GAP) out.push(`apart: inks ${i} and ${j} (${ti})`);
    // (three degrees wide of the bands: a hue drawn at a band's edge reads back from its hex a little either side)
    const rg = (a: number, b: number) => inBand(d.degs[a], [RED[0] - 3, RED[1] + 3]) && inBand(d.degs[b], [GREEN[0] - 3, GREEN[1] + 3]);
    if (ti === tj && ti !== "white" && (rg(i, j) || rg(j, i))) out.push(`red-green: inks ${i} and ${j}`);
  }
  const hued = d.degs.filter((_, i) => d.tiers[i] !== "white");
  const spread = Math.max(0, ...hued.flatMap((a) => hued.map((b) => hueGap(a, b))));
  const ls = hexes.map((x) => oklab(x)[0]);
  if (spread < SPREAD_GAP && Math.max(...ls) - Math.min(...ls) < SPREAD_L) out.push("contrast");
  if (!NIGHT_BANDS.some((b) => inBand(d.night, b))) out.push("night");
  if (cls === "still" || cls === "slow") { if (hexes[0] === hexes[1]) out.push("lively: the axis is one colour"); }
  else {
    const pairs = new Set(PAIRS.filter(([a, b]) => pairable(d, hexes, a, b)).map(([a, b]) => [hexes[a], hexes[b]].sort().join()));
    if (pairs.size < 3) out.push(`lively: ${pairs.size} pairs`);
  }
  return out;
}

/** Odds drawn from: the index the draw u in [0, 1) falls on. */
function drawIndex(weights: number[], u: number): number {
  const total = weights.reduce((a, b) => a + b, 0);
  let x = u * total;
  for (let i = 0; i < weights.length; i++) { x -= weights[i]; if (x < 0) return i; }
  return weights.length - 1;
}

/** The families' shares of the tags' weight (squared, so the leading family leads clearly), the ruled-out ones none. */
export function familyShares(tags: Record<string, number>): { shares: Record<Family, number>; total: number; vetoed: Family[] } {
  const { scores, vetoed } = familyRead(tags);
  const live = FAMILIES.filter((f) => !vetoed.includes(f));
  const total = live.reduce((a, f) => a + Math.max(0, scores[f]), 0);
  const sq = live.reduce((a, f) => a + Math.max(0, scores[f]) ** 2, 0);
  const shares = Object.fromEntries(FAMILIES.map((f) => [f, sq > 0 && live.includes(f) ? Math.max(0, scores[f]) ** 2 / sq : 0])) as Record<Family, number>;
  return { shares, total, vetoed };
}

/** The key's odds, degree by degree: the whole wheel and the families' regions (by their shares), less the colours a
 *  ruled-out family takes away. */
export function keyOdds(tags: Record<string, number>): number[] {
  const { shares, total, vetoed } = familyShares(tags);
  const tilt = TILT * Math.min(1, total / TILT_FULL);
  const zone = new Array<number>(360).fill(0);
  for (const f of FAMILIES) for (const [c, w, k] of ZONES[f]) for (let h = 0; h < 360; h++) zone[h] += shares[f] * k * Math.exp(-0.5 * (hueGap(h, c) / w) ** 2);
  const allowed = (h: number) => !vetoed.some((f) => { const b = VETO_BAND[f]; return !!b && inBand(h, b); });
  const zSum = zone.reduce((a, b, h) => a + (allowed(h) ? b : 0), 0);
  const fSum = Array.from({ length: 360 }, (_, h) => h).filter(allowed).length;
  return Array.from({ length: 360 }, (_, h) => (allowed(h) ? (1 - (zSum > 0 ? tilt : 0)) / fSum + (zSum > 0 ? (tilt * zone[h]) / zSum : 0) : 0));
}

/** The odds of each scheme or style: the class's, leant by the families' shares. */
function leant<K extends string>(keys: K[], base: Record<K, number>, lean: Record<Family, Partial<Record<K, number>>>, shares: Record<Family, number>): number[] {
  const any = FAMILIES.some((f) => shares[f] > 0);
  return keys.map((k) => base[k] * (any ? FAMILIES.reduce((a, f) => a + shares[f] * (lean[f][k] ?? 1), 0) : 1));
}

/** The night's hue: the key's or its partner's where one is near the night's bands (the colours most worn), else the
 *  palette's hue nearest them, brought into them. */
function nightOf(degs: number[], u: number): number {
  const nearest = (hs: number[]): [number, number] => {
    let bestD = Infinity, into = hs[0];
    for (const h of hs) for (const [a, b] of NIGHT_BANDS) {
      const inside = inBand(h, [a, b]);
      const d = inside ? 0 : Math.min(hueGap(h, a), hueGap(h, b));
      if (d < bestD - 1e-9) { bestD = d; into = inside ? h : hueGap(h, a) < hueGap(h, b) ? a : b; }
    }
    return [into, bestD];
  };
  const worn = nearest(degs.slice(0, 2));
  const into = worn[1] <= 30 ? worn[0] : nearest(degs)[0];
  // a few degrees of the seed's, staying in the band
  const j = Math.round((u - 0.5) * 8);
  return NIGHT_BANDS.some((b) => inBand(into + j, b)) ? norm(into + j) : norm(into);
}

/** How many draws a palette is given to keep every avoid rule before the song falls back to its family, and how many
 *  of them keep one key (a key is given every scheme and style it may take before another key is drawn, so the
 *  rules thin the schemes a key may wear rather than the keys: a cream key wears a saturated partner, never only
 *  whites). */
export const DRAWS = 48;
const KEY_DRAWS = 8;

/** The seed's palette for a song: up to DRAWS draws, the first that keeps every avoid rule (null: none did). */
export function drawPalette(tags: Record<string, number>, cls: Cls, seed: number): Drawn | null {
  const { shares, vetoed } = familyShares(tags);
  const keys = keyOdds(tags);
  const schemeOdds = leant(SCHEMES, SCHEME_ODDS[cls], FAMILY_SCHEME, shares), styleOdds = leant(STYLES, STYLE_ODDS[cls], FAMILY_STYLE, shares);
  for (let attempt = 0; attempt < DRAWS; attempt++) {
    const u = (k: string) => chance(seed, `palette:${k}#${attempt}`);
    const k = Math.floor(attempt / KEY_DRAWS), uk = (x: string) => chance(seed, `palette:${x}#k${k}`);
    const key = norm(drawIndex(keys, uk("key")) + uk("key-fine") - 0.5);
    const scheme = SCHEMES[drawIndex(schemeOdds, u("scheme"))], style = STYLES[drawIndex(styleOdds, u("style"))];
    const mirror = u("mirror") < 0.5 ? 1 : -1;
    const layout = inksOf(scheme, u("alt") < 0.5);
    // every hue but the key a few degrees off its scheme's, the same for the inks sharing an offset
    const jit = (o: number) => (o === 0 ? 0 : Math.round((u(`jitter${o}`) - 0.5) * 12));
    const degs = layout.map(([o]) => norm(Math.round((key + mirror * o + jit(o)) * 10) / 10));
    const tiers = layout.map(([, t]) => t);
    if (style === "tints") {
      for (let i = 1; i < 5; i++) if (tiers[i] === "full" && u(`tint${i}`) < 0.5) tiers[i] = "tint";
      const first = tiers.indexOf("full", 1);
      if (!tiers.slice(1).includes("tint") && first > 0) tiers[first] = "tint";
    } else if (style === "white") for (let i = 1; i < 5; i++) tiers[i] = "white";
    const d: Drawn = { key: degs[0], scheme, style, degs, tiers, night: nightOf(degs, u("night")), attempt };
    if (!avoids(d, cls, vetoed).length) return d;
  }
  return null;
}

/** A drawn palette as the looks wear it. */
function drawnPalette(d: Drawn, cls: Cls, seed: number): SongPalette {
  const hues = d.degs.map((h, i) => inkHex(h, d.tiers[i]));
  const lights = d.degs.map((h, i) => inkLight(h, d.tiers[i]));
  const night = hsl(d.night, NIGHT_LIGHT);
  // the accent: a lighter tint of the primary (a full colour's as the families', a tint's or a white's a little lighter)
  const accent = (i: number) => hsl(d.degs[i], d.tiers[i] === "full" ? Math.min(0.86, lights[i] + 0.14) : Math.min(0.96, lights[i] + 0.06));
  const variety: Variety = cls === "still" || cls === "slow" ? "axis" : "many";
  const pairAt = (i: number): [number, number] => {
    for (let t = 0; t < PAIRS.length; t++) { const p = PAIRS[(i + t) % PAIRS.length]; if (pairable(d, hues, p[0], p[1])) return p; }
    return PAIRS[i % PAIRS.length];
  };
  const slots = (a: number, b: number): Record<Slot, string> => ({ primary: hues[a], secondary: hues[b], accent: accent(a), white: "#ffffff", warm: "#fff0d8", night });
  return {
    drawn: d, name: `drawn: ${d.scheme}, ${d.style}, key ${Math.round(d.key)}`, variety, hues, base: slots(0, 1),
    scene(lookId: string) {
      const [a, b] = variety === "axis" ? [0, 1] : pairAt(hashKey(seed, `palette:look:${lookId}`) % PAIRS.length);
      return slots(a, b);
    },
  };
}

/** The title's face by the song's vibe (rig/README.md, "Title faces by vibe"): genre first, then mood and energy, read
 *  on how far the song stands out on each tag (TYPICAL). A face may need tags (each standing out by NEED or more): the
 *  Roman capitals are the symphonic metal's (orchestral strings over heavy metal: Amaranth, where the plain sum gave
 *  the metal stencil; the owner, 2026-11-09), Centaur the orchestral soundtrack's (orchestral and dreamy: the Vagrant
 *  Story opening). The heavy sans is hip-hop's and the disco serif funk's and disco's, each needing its genre tag
 *  (the tagger's since 2026-11-10; before, they read the nearest tags it had: an angry, dense song for In Da Club, a
 *  euphoric one neither electronic nor energetic for Get Lucky). Fitted on the twelve analysed songs. */
const NEED = 0.03;
const FACES: { font: string; weight?: string; style?: string; tags: Record<string, number>; needs?: string[]; from: string }[] = [
  { font: "'Kristen ITC', 'Segoe Print', sans-serif", weight: "bold", tags: { "alternative rock": 0.8, "energetic, intense, powerful music": 0.6, "aggressive, heavy, brutal music": 0.3, "distorted electric guitars": 0.3, "very fast, frantic music": 0.3 }, from: "sk8er-boi" },
  { font: "Gabriola, 'Palatino Linotype', serif", tags: { "ballad": 2, "melancholic, sad music": 1, "pop": 0.5, "acoustic instruments": 1 }, from: "someone-like-you" },
  { font: "'Agency FB', 'Bahnschrift SemiBold Condensed', sans-serif", weight: "bold", tags: { "psytrance, psychedelic trance": 1, "very fast, frantic music": 1, "thrash metal": 0.3 }, needs: ["psytrance, psychedelic trance"], from: "becoming-insane" },
  { font: "Stencil, 'Bernard MT Condensed', serif", tags: { "heavy metal": 1, "thrash metal": 1, "aggressive, heavy, brutal music": 0.6, "distorted electric guitars": 0.6 }, from: "the vibe table (One)" },
  { font: "'Perpetua Titling MT', Centaur, serif", tags: { "orchestral strings": 8, "heavy metal": 0.5, "thrash metal": 0.5 }, needs: ["orchestral strings", "heavy metal"], from: "the vibe table (Amaranth)" },
  { font: "Centaur, 'Perpetua Titling MT', serif", tags: { "orchestral strings": 4, "dreamy, atmospheric, ambient music": 1, "tense, anxious, suspenseful music": 1, "dark, menacing, ominous music": 1 }, needs: ["orchestral strings", "dreamy, atmospheric, ambient music"], from: "the vibe table (the Vagrant Story opening)" },
  { font: "'Franklin Gothic Heavy', Impact, sans-serif", tags: { "hip-hop, rap": 1, "dense, wall-of-sound arrangement": 0.3, "angry, furious music": 0.3 }, needs: ["hip-hop, rap"], from: "the vibe table (In Da Club)" },
  { font: "'Cooper Black', Broadway, serif", tags: { "funk, disco": 1, "euphoric, uplifting, joyful music": 0.5 }, needs: ["funk, disco"], from: "the vibe table (Get Lucky)" },
  { font: "Georgia, 'Century Schoolbook', serif", style: "italic", tags: { "folk rock": 1.2, "sparse, minimal arrangement": 0.5, "alternative rock": 0.3 }, from: "losing-my-religion" },
  { font: "'Century Gothic', 'Tw Cen MT', sans-serif", tags: { "dreamy, atmospheric, ambient music": 2, "calm, quiet, gentle music": 1, "sparse, minimal arrangement": 1, "melancholic, sad music": 0.5, "electronic synthesizers": 0.5 }, from: "children" },
  { font: "'Eras Bold ITC', 'Bahnschrift SemiBold', sans-serif", tags: { "electronic dance music": 1, "euphoric, uplifting, joyful music": 1, "energetic, intense, powerful music": 0.5, "moderate energy music": 0.5 }, needs: ["electronic dance music"], from: "sandstorm" },
];

export function faceFor(tags: Record<string, number>): { font: string; weight?: string; style?: string; from: string } {
  const d = standout(tags);
  let best = FACES[0], bestScore = -Infinity;
  for (const f of FACES) {
    if (f.needs?.some((t) => (d[t] ?? 0) < NEED)) continue;
    let s = 0;
    for (const [t, w] of Object.entries(f.tags)) s += (d[t] ?? 0) * w;
    if (s > bestScore + 1e-9) { best = f; bestScore = s; }
  }
  const { font, weight, style, from } = best;
  return { font, ...(weight ? { weight } : {}), ...(style ? { style } : {}), from };
}

/** For the docs and the tests: every family's first colourway is the sheet it came from. */
export const FAMILY_FROM: Record<Family, string> = Object.fromEntries(FAMILIES.map((f) => [f, WAYS[f].from])) as Record<Family, string>;
export { pick };
