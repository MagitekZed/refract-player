// The wardrobe (the owner, 2026-11-19, of the rebuilt players' one T-shirt, jeans and boots: "sounds good with neutral
// wardrobe for now, but we'll definitely want to do more later"; 2026-11-20, of a first list of six garments: "lets
// add more, we can be creative and can layer thing potentially"). What a player wears, in layers:
//
//   a top        a T-shirt (as every player wore), one with long sleeves, a sleeveless one, a buttoned shirt, a hoodie
//   over it      nothing, a jacket, a vest, a blazer, an open shirt
//   a bottom     jeans (as built), shorts, a skirt, or the top's own cloth on down as a dress
//   shoes        boots (as built), sneakers
//   a hat        none, a beanie, a cap, a cap worn backwards, a brimmed hat
//   and extras   shades, a scarf, wristbands, a chain, a tie, a shirt tied round the waist
//
// Who wears what is drawn from the show's seed with the rest of a player's character (src/performer.ts characterOf),
// after everything a character had before, so no player's hair, build or groove moves. Each garment's odds are a
// man's or a woman's (ODDS) times what the kind of music makes of it (TILT, by the song's family as the finishes and
// the cuts read it; `rock` for a rock song in one of the show bands' families) times what the player's part makes of
// it (PART: a drummer plays in no blazer). This file is the choosing; the shapes are src/figure-wardrobe.ts.
import type { Role } from "./stage";

export type Top = "tee" | "long" | "sleeveless" | "shirt" | "hoodie";
export type Over = "none" | "jacket" | "vest" | "blazer" | "open";
export type Bottom = "jeans" | "shorts" | "skirt" | "dress";
export type Shoes = "boots" | "sneakers";
export type Hat = "none" | "beanie" | "cap" | "back-cap" | "brim";
export type Extra = "shades" | "scarf" | "wristbands" | "chain" | "tie" | "waist";
export const TOPS: readonly Top[] = ["tee", "long", "sleeveless", "shirt", "hoodie"];
export const OVERS: readonly Over[] = ["none", "jacket", "vest", "blazer", "open"];
export const BOTTOMS: readonly Bottom[] = ["jeans", "shorts", "skirt", "dress"];
export const SHOES: readonly Shoes[] = ["boots", "sneakers"];
export const HATS: readonly Hat[] = ["none", "beanie", "cap", "back-cap", "brim"];
export const EXTRAS: readonly Extra[] = ["shades", "scarf", "wristbands", "chain", "tie", "waist"];

/** A cloth: its colour (sRGB) and how rough it is (leather shines, wool does not). */
export type Cloth = [colour: number, rough: number];
/** What a player wears. `rolled`: a long sleeve pushed up to the elbow. `legs`: under shorts, a skirt or a dress,
 *  bare or in tights. The colours are each piece's own; the top's is the player's shirt's (the finish's, by the
 *  role: src/finishes.ts), and jeans are the finish's too. */
export interface Outfit {
  top: Top; over: Over; bottom: Bottom; shoes: Shoes; hat: Hat; extras: Extra[]; rolled: boolean; legs: "bare" | "tights";
  cloth: { over: Cloth; bottom: Cloth | null; hat: Cloth; shoes: Cloth; scarf: Cloth; waist: Cloth };
}
/** What every player wore, and wears with `?wardrobe=0`. */
export const PLAIN_OUTFIT: Outfit = { top: "tee", over: "none", bottom: "jeans", shoes: "boots", hat: "none", extras: [], rolled: false, legs: "bare", cloth: { over: [0x141416, 0.42], bottom: null, hat: [0x18181c, 0.95], shoes: [0x15110e, 0.36], scarf: [0xd8ceb8, 0.95], waist: [0x8a2a22, 0.9] } };

type Odds<K extends string> = Record<K, number>;
type Tilt = { top?: Partial<Odds<Top>>; over?: Partial<Odds<Over>>; bottom?: Partial<Odds<Bottom>>; shoes?: Partial<Odds<Shoes>>; hat?: Partial<Odds<Hat>>; extra?: Partial<Odds<Extra>> };

/** The odds before any tilt: a man's and a woman's. An extra's is its own chance (each is drawn apart). */
export const ODDS = {
  top: { m: { tee: 0.48, long: 0.16, sleeveless: 0.1, shirt: 0.16, hoodie: 0.1 }, f: { tee: 0.4, long: 0.16, sleeveless: 0.2, shirt: 0.14, hoodie: 0.1 } } as Record<"m" | "f", Odds<Top>>,
  over: { none: 0.52, jacket: 0.2, vest: 0.09, blazer: 0.08, open: 0.11 } as Odds<Over>,
  bottom: { m: { jeans: 0.9, shorts: 0.1, skirt: 0, dress: 0 }, f: { jeans: 0.52, shorts: 0.1, skirt: 0.22, dress: 0.16 } } as Record<"m" | "f", Odds<Bottom>>,
  shoes: { boots: 0.6, sneakers: 0.4 } as Odds<Shoes>,
  hat: { none: 0.74, beanie: 0.09, cap: 0.07, "back-cap": 0.03, brim: 0.07 } as Odds<Hat>,
  extra: { shades: 0.1, scarf: 0.07, wristbands: 0.22, chain: 0.1, tie: 0.3, waist: 0.08 } as Odds<Extra>,
  /** a long sleeve pushed up; tights under a skirt or a dress */
  rolled: 0.35, tights: 0.4,
};

/** What a kind of music makes of the odds (a factor a garment; 1 where it says nothing): metal sleeveless, in
 *  leather and a battle vest, studded; the electric family in bombers, shades and thin ties; a dark folk-rock song in
 *  flannel, open over a T-shirt or tied round the waist, a beanie; a warm ballad in a shirt and a blazer, a scarf, a
 *  dress; a dream much the same and bare-headed; hip-hop and pop in hoodies, caps, chains and sneakers; disco in open
 *  collars, waistcoats, white suits and medallions; a rock song in a show band's family in leather and flannel. */
export const TILT: Record<string, Tilt> = {
  blood: { top: { sleeveless: 3, tee: 1.3, shirt: 0.15, hoodie: 0.7, long: 0.8 }, over: { jacket: 1.6, vest: 3, blazer: 0, open: 0.5 }, bottom: { skirt: 0.5, dress: 0.2, shorts: 0.5 }, shoes: { boots: 3 }, hat: { brim: 0, cap: 0.3, "back-cap": 0.3 }, extra: { wristbands: 3, chain: 1.5, scarf: 0.15, tie: 0, shades: 1.2 } },
  uv: { top: { long: 1.5, shirt: 1.3, hoodie: 1.5, sleeveless: 0.7 }, over: { jacket: 1.4, blazer: 1.3, open: 0.6, vest: 0.6 }, shoes: { sneakers: 2 }, hat: { cap: 1.5, beanie: 1.5, brim: 0.3 }, extra: { shades: 3, tie: 1.6, scarf: 0.5, waist: 0.4 } },
  "night-candle": { top: { shirt: 1.8, long: 1.3, sleeveless: 0.6 }, over: { open: 2.6, jacket: 1.3, blazer: 0.5 }, shoes: { boots: 1.6 }, hat: { beanie: 2.2, brim: 1.5, "back-cap": 0.3 }, extra: { waist: 3, scarf: 1.5, chain: 0.5, shades: 0.6 } },
  candle: { top: { shirt: 2, long: 1.5, sleeveless: 0.3, hoodie: 0.5 }, over: { blazer: 2.2, vest: 1.4, jacket: 0.8 }, bottom: { dress: 2, skirt: 1.5, shorts: 0.4 }, hat: { brim: 2, "back-cap": 0, cap: 0.4 }, extra: { scarf: 3, tie: 1.3, shades: 0.3, chain: 0.4, wristbands: 0.4, waist: 0.4 } },
  dream: { top: { shirt: 1.6, long: 1.6, sleeveless: 0.6, hoodie: 0.6 }, over: { blazer: 2, vest: 1.2, jacket: 0.7 }, bottom: { dress: 2.5, skirt: 1.5, shorts: 0.4 }, hat: { beanie: 0.5, cap: 0.3, "back-cap": 0, brim: 0.6 }, extra: { scarf: 2.2, shades: 0.4, chain: 0.5, wristbands: 0.4, waist: 0.3 } },
  hot: { top: { hoodie: 3, tee: 1.2, shirt: 0.5 }, over: { jacket: 1.3, vest: 0.5, blazer: 0.3, open: 0.8 }, bottom: { shorts: 2 }, shoes: { sneakers: 3 }, hat: { cap: 3, "back-cap": 4, beanie: 1.6, brim: 0.3 }, extra: { chain: 3, shades: 2, scarf: 0.2, tie: 0.3 } },
  sand: { top: { shirt: 2.6, hoodie: 0.2, long: 0.8 }, over: { blazer: 2.2, vest: 2.2, jacket: 0.7, open: 0.6 }, bottom: { dress: 2.5, skirt: 1.5, shorts: 0.5 }, hat: { brim: 1.6, beanie: 0.3, cap: 0.4, "back-cap": 0.2 }, extra: { chain: 3, shades: 2, tie: 0.5, waist: 0.2, wristbands: 0.6 } },
  rock: { top: { tee: 1.3, sleeveless: 1.5, shirt: 0.8 }, over: { jacket: 2, vest: 1.5, open: 1.6, blazer: 0.3 }, shoes: { sneakers: 1.4 }, hat: { beanie: 1.5, brim: 0.4 }, extra: { wristbands: 2.2, waist: 2, shades: 1.3, tie: 0.8 } },
};

/** What a player's part makes of the odds: a drummer plays in little (no blazer, no scarf, nothing with a brim, and
 *  seldom a skirt: one lies badly over a seated lap, so a pianist's is a little rarer too); a
 *  DJ in a hoodie or a cap, in shades; whoever sings dresses for the front of the stage; a guitar's strap lies badly
 *  on a scarf. */
export const PART: Partial<Record<Role, Tilt>> = {
  drums: { top: { sleeveless: 2.2, tee: 1.3, shirt: 0.4, hoodie: 0.4 }, over: { none: 2.5, blazer: 0, jacket: 0.3, open: 0.6 }, bottom: { skirt: 0.1, dress: 0.05, shorts: 2 }, hat: { brim: 0 }, extra: { scarf: 0, tie: 0.3, wristbands: 1.5 } },
  dj: { top: { hoodie: 2, tee: 1.2, shirt: 0.6 }, over: { blazer: 0.4 }, hat: { cap: 2, "back-cap": 2, beanie: 1.5, brim: 0.3 }, extra: { shades: 2, scarf: 0.3 } },
  vocals: { over: { none: 0.7 }, extra: { scarf: 1.5, shades: 1.2 } },
  guitar: { extra: { scarf: 0.4 } },
  bass: { extra: { scarf: 0.4 } },
  piano: { over: { blazer: 1.8 }, bottom: { dress: 0.7, skirt: 0.6 }, hat: { cap: 0.5, "back-cap": 0.3 } },
};

/** The cuts a hat sits on: hair that lies close to the skull over the head (a quiff, an afro, a mohawk's ridge and a
 *  bun stand through one). */
export const HAT_CUTS: readonly string[] = ["short", "buzz", "bald", "long", "shoulder", "bob", "shag", "tied"];

/** The cloths a piece is cut from, by the kind of music (`any`: where a family has none of its own). An over layer's
 *  by what it is: a jacket's leather and denim, a blazer's suiting, a vest's, an open shirt's flannel. */
const LEATHER: Cloth = [0x141416, 0.42], BROWN: Cloth = [0x4a2c1a, 0.46], DENIM: Cloth = [0x34496e, 0.86], BLACK_DENIM: Cloth = [0x1c1e24, 0.86], OLIVE: Cloth = [0x4a5236, 0.8];
export const CLOTHS = {
  jacket: { any: [LEATHER, DENIM, BROWN, OLIVE], blood: [LEATHER, LEATHER, BLACK_DENIM], uv: [LEATHER, OLIVE, [0x2a2a30, 0.5], [0xc8c8cc, 0.5]], "night-candle": [DENIM, BROWN, OLIVE], candle: [BROWN, DENIM, [0x6a4a2a, 0.7]], dream: [DENIM, [0xd8d0c0, 0.8]], hot: [[0xb01c24, 0.6], OLIVE, [0x1a1a1e, 0.6], [0xe8e8e8, 0.6]], sand: [[0xe8e0cc, 0.7], BROWN, [0x7a2a5a, 0.6]], rock: [LEATHER, LEATHER, DENIM, BLACK_DENIM] },
  vest: { any: [BLACK_DENIM, DENIM, LEATHER, [0x3a3a40, 0.85]], blood: [BLACK_DENIM, LEATHER, DENIM], candle: [[0x4a4038, 0.88], [0x2a3038, 0.88]], dream: [[0x3a3a44, 0.88], [0xd0c8b8, 0.88]], sand: [[0xe8e0cc, 0.8], [0x6a1a2a, 0.7], [0x1a1a1e, 0.7]], rock: [BLACK_DENIM, DENIM, LEATHER] },
  blazer: { any: [[0x1a1a1e, 0.8], [0x22283a, 0.8], [0x4a4a50, 0.82]], uv: [[0x1a1a1e, 0.7], [0x6a1a8a, 0.7], [0xd8d8dc, 0.7]], candle: [[0x5a2a2a, 0.85], [0x3a3024, 0.85], [0x22283a, 0.85]], dream: [[0xd8d0c0, 0.85], [0x8a94a8, 0.85], [0x22283a, 0.85]], sand: [[0xf0ece0, 0.75], [0x8a1a3a, 0.7], [0x1a4a8a, 0.7], [0xd8a020, 0.7]] },
  open: { any: [[0x8a2a22, 0.9], [0x2f4a36, 0.9], [0x2c4266, 0.9], [0x6a7a8a, 0.9]], "night-candle": [[0x8a2a22, 0.9], [0x2f4a36, 0.9], [0x6a4a22, 0.9]], hot: [[0xe8e8e8, 0.9], [0x2c4266, 0.9]], sand: [[0xf0e0b0, 0.85], [0xd04a2a, 0.85]], rock: [[0x8a2a22, 0.9], [0x2f4a36, 0.9], [0x3a3a40, 0.9]] },
  // (a skirt's or shorts' own cloth; jeans are the finish's, a dress is its top's)
  skirt: { any: [[0x16161a, 0.85], [0x34496e, 0.86], [0x7a1a22, 0.85], [0x4a4a50, 0.85]], blood: [[0x16161a, 0.6], [0x5a1418, 0.85]], candle: [[0x6a5a3a, 0.9], [0x5a2a2a, 0.9], [0x2a3a4a, 0.9]], dream: [[0xe0d8cc, 0.9], [0x8a94a8, 0.9]], hot: [[0xe83a8a, 0.8], [0x16161a, 0.8], [0xf0f0f0, 0.8]], sand: [[0xd8a020, 0.6], [0xe8e8e8, 0.7], [0xc02a6a, 0.6]] },
  shorts: { any: [[0x34496e, 0.86], [0x8a7a5a, 0.88], [0x1c1e24, 0.86]], blood: [[0x1c1e24, 0.86], [0x3a4030, 0.86]], hot: [[0x1a1a1e, 0.8], [0x8a7a5a, 0.88], [0xb01c24, 0.8]] },
  beanie: { any: [[0x18181c, 0.95], [0x5a5a60, 0.95], [0x7a1a22, 0.95], [0xb08a20, 0.95], [0x22304a, 0.95]], blood: [[0x18181c, 0.95], [0x3a3a40, 0.95]] },
  cap: { any: [[0x18181c, 0.85], [0xb01c24, 0.85], [0xe8e8e8, 0.85], [0x22304a, 0.85], [0x2f4a36, 0.85]] },
  brim: { any: [[0x18181c, 0.9], [0x8a6a44, 0.9], [0x4a3222, 0.9], [0x5a5a60, 0.9]], sand: [[0xf0ece0, 0.85], [0x18181c, 0.85]] },
  sneakers: { any: [[0xe8e8e4, 0.8], [0x18181c, 0.8], [0xb01c24, 0.8], [0x22304a, 0.8]] },
  scarf: { any: [[0xd8ceb8, 0.95], [0x7a1a22, 0.95], [0xb08a20, 0.95], [0x5a5a60, 0.95], [0x2c4266, 0.95]] },
} as Record<string, Record<string, Cloth[]>>;

/** What the kind of music is, for an outfit (performer.ts MusicKind): the song's family and whether it is a rock song. */
export interface WardrobeKind { family: string | null; rock: boolean }
const tiltOf = (kind: WardrobeKind | null): Tilt => (!kind || !kind.family ? {} : kind.rock && (kind.family === "hot" || kind.family === "sand") ? TILT.rock : TILT[kind.family] ?? {});
const clothKey = (kind: WardrobeKind | null): string => (!kind || !kind.family ? "any" : kind.rock && (kind.family === "hot" || kind.family === "sand") ? "rock" : kind.family);

/** One of `odds`' keys by a draw `u` (0 to 1), each one's odds times the tilts'. */
export function pick<K extends string>(odds: Odds<K>, u: number, ...tilts: (Partial<Odds<K>> | undefined)[]): K {
  const keys = Object.keys(odds) as K[], w = keys.map((k) => tilts.reduce((x, t) => x * (t?.[k] ?? 1), odds[k])), all = w.reduce((s, x) => s + x, 0);
  let x = Math.min(0.999999, Math.max(0, u)) * all;
  for (let i = 0; i < keys.length; i++) { if (x < w[i]) return keys[i]; x -= w[i]; }
  return keys[0];
}
const clothOf = (piece: string, kind: WardrobeKind | null, u: number): Cloth => { const t = CLOTHS[piece], l = t[clothKey(kind)] ?? t.any; return l[Math.min(l.length - 1, Math.floor(Math.max(0, Math.min(0.999999, u)) * l.length))]; };

/** A player's outfit: `next` the character's own draws (each call a number 0 to 1), their part, their build, their
 *  cut (a hat needs hair that lies under it) and the kind of music. The draws are always the same in number and
 *  order, whatever is drawn, so one garment's odds do not move another's draw. */
export function outfitOf(next: () => number, role: Role, fem: boolean, cut: string, kind: WardrobeKind | null = null): Outfit {
  const T = tiltOf(kind), P = PART[role] ?? {}, b = fem ? "f" : "m";
  const u = Array.from({ length: 20 }, () => next());
  const top = pick(ODDS.top[b], u[0], T.top, P.top);
  // (a hoodie is a layer already: under a jacket or a vest sometimes, never under a blazer or an open shirt)
  const over = pick(ODDS.over, u[1], T.over, P.over, top === "hoodie" ? { blazer: 0, open: 0, none: 2 } : top === "sleeveless" ? { blazer: 0.3 } : undefined);
  const bottom = pick(ODDS.bottom[b], u[2], T.bottom, P.bottom, top === "hoodie" ? { dress: 0 } : undefined);
  const shoes = pick(ODDS.shoes, u[3], T.shoes, P.shoes, bottom === "shorts" ? { sneakers: 2 } : undefined);
  const hat = HAT_CUTS.includes(cut) ? pick(ODDS.hat, u[4], T.hat, P.hat) : "none";
  const chance = (e: Extra) => ODDS.extra[e] * (T.extra?.[e] ?? 1) * (P.extra?.[e] ?? 1);
  const extras = EXTRAS.filter((e, i) => {
    // a tie goes with a buttoned shirt and nothing else; a scarf not under a hood; a shirt round the waist not over
    // a dress nor under a blazer; wristbands on bare wrists
    if (e === "tie" && top !== "shirt") return false;
    if (e === "scarf" && top === "hoodie") return false;
    if (e === "waist" && (bottom === "dress" || over === "blazer")) return false;
    return u[5 + i] < chance(e);
  });
  const longSleeve = top === "long" || top === "shirt" || top === "hoodie" || over === "jacket" || over === "blazer" || over === "open";
  const rolled = (top === "long" || top === "shirt") && over !== "jacket" && over !== "blazer" && u[11] < ODDS.rolled;
  return {
    top, over, bottom, shoes, hat, rolled, legs: (bottom === "skirt" || bottom === "dress") && u[12] < ODDS.tights ? "tights" : "bare",
    extras: longSleeve && !rolled ? extras.filter((e) => e !== "wristbands") : extras,
    cloth: {
      over: over === "none" ? PLAIN_OUTFIT.cloth.over : clothOf(over, kind, u[13]),
      bottom: bottom === "skirt" || bottom === "shorts" ? clothOf(bottom, kind, u[14]) : null,
      hat: hat === "none" ? PLAIN_OUTFIT.cloth.hat : clothOf(hat === "back-cap" ? "cap" : hat, kind, u[15]),
      shoes: shoes === "sneakers" ? clothOf("sneakers", kind, u[16]) : PLAIN_OUTFIT.cloth.shoes,
      scarf: clothOf("scarf", kind, u[17]), waist: clothOf("open", kind, u[18]),
    },
  };
}

/** An outfit from an asked-for list (a page's `&wear=`): garments' names apart by commas, each in its own layer
 *  (`hoodie,jacket,skirt,sneakers,beanie,shades`); `rolled` and `tights` too. What is not named is plain. */
export function outfitAsked(asked: string, base: Outfit = PLAIN_OUTFIT): Outfit {
  const o: Outfit = { ...base, extras: [...base.extras], cloth: { ...base.cloth } };
  for (const w of asked.split(",").map((s) => s.trim()).filter(Boolean)) {
    if ((TOPS as readonly string[]).includes(w)) o.top = w as Top;
    else if (w !== "none" && (OVERS as readonly string[]).includes(w)) { o.over = w as Over; o.cloth.over = (CLOTHS[w].any)[0]; }
    else if ((BOTTOMS as readonly string[]).includes(w)) { o.bottom = w as Bottom; o.cloth.bottom = w === "skirt" || w === "shorts" ? CLOTHS[w].any[0] : null; }
    else if ((SHOES as readonly string[]).includes(w)) { o.shoes = w as Shoes; if (w === "sneakers") o.cloth.shoes = CLOTHS.sneakers.any[0]; }
    else if (w !== "none" && (HATS as readonly string[]).includes(w)) { o.hat = w as Hat; o.cloth.hat = CLOTHS[w === "back-cap" ? "cap" : w].any[0]; }
    else if ((EXTRAS as readonly string[]).includes(w)) { if (!o.extras.includes(w as Extra)) o.extras.push(w as Extra); }
    else if (w === "rolled") o.rolled = true;
    else if (w === "tights") o.legs = "tights";
  }
  return o;
}
