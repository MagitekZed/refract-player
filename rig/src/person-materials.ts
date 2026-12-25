// What a rebuilt player is made of (src/figure-detail.ts), in the show's own light (src/shine.ts): skin, a neutral
// wardrobe (a T-shirt in the player's own colour, jeans, boots, a belt), hair, the face's few dark shapes. A player's
// colours are drawn from the show's seed (performer.ts characterOf: the skin's tone, the hair's, the jeans'), the
// shirt is the role's (band-rig.ts CLOTHES), so a band is told apart as it was.
//
// The wardrobe is this table: another kind of music's is another table (the owner, 2026-11-20: "sounds good with
// neutral wardrobe for now, but we'll definitely want to do more later").
import { Color, DoubleSide } from "three";
import { MeshStandardNodeMaterial } from "three/webgpu";
import { attribute, vec3 } from "three/tsl";
import { shinyByBeams, type Room } from "./shine";
import type { ShadowSource } from "./shadows";
import type { LightBuffer } from "./lights";
import type { PersonMaterials } from "./figure-detail";
import { PLAIN_OUTFIT, type Outfit } from "./wardrobe";

/** The tones a player's skin, hair and jeans are drawn from (sRGB). */
export const PEOPLE = {
  skin: [0xf0c8a6, 0xe2ae88, 0xc98f66, 0xa87350, 0x7c5038, 0x573a2c],
  hair: [0x16110e, 0x2c1c12, 0x4a2e18, 0x74502a, 0xa67c40, 0x7e2c16],
  jeans: [0x232f48, 0x14161b, 0x34405a, 0x1c2230],
  boot: 0x15110e, belt: 0x120e0c, eye: 0x0c0806, white: 0xcfc9c0, mouth: 0x1a0606, strap: 0x100c0a, metal: 0xb8b8c0, stick: 0xc9a46a,
  /** the eyes' colours: the browns first (a darker skin's are of those two) */
  iris: [0x3a1e0c, 0x5a3416, 0x6e6030, 0x4c6e90, 0x4e7c56],
  /** how far the light wraps round skin (src/shine.ts `soft`) */
  soft: 0.4,
  /** a surface this rough and rougher shows no highlight: cloth, a brow (src/shine.ts `plain`) */
  dull: 0.8,
  /** the lips: the skin's own colour mixed towards this, by this much (a man's, a woman's) */
  lip: 0x8e3a44, lips: { m: 0.22, f: 0.58 },
  /** how much of its colour a player's surface gives back: a little under the gear's, as the show's figures were */
  shade: 0.88,
  /** a brow is darker than the hair it goes with */
  brow: 0.5,
  /** the small detail (src/figure-detail.ts SMALL): a nail is the skin's colour mixed toward this by this much; the
   *  jeans' thread their colour mixed toward this; the shirt's ribbing gives back this much of its colour; a sole
   *  and the laces */
  nail: 0xf2d6cc, nails: 0.45, thread: 0xb8894a, threads: 0.32, trim: 0.78, sole: 0x3a2b1f,
  /** the wardrobe's own (src/wardrobe.ts gives each garment its cloth): tights, a sneaker's rubber, shades' lenses,
   *  a chain's gold (each a colour and a roughness) */
  tights: [0x15151b, 0.72] as [number, number], rubber: [0xe6e4dc, 0.6] as [number, number], lens: [0x07070a, 0.14] as [number, number], gold: [0xd6a838, 0.28] as [number, number],
  /** an eye's white gives back this much less than its colour: it lies in a socket under a lid, and nothing here
   *  casts a shadow, so in a follow spot at full it was the brightest thing on the stage (two lit dots in a face) */
  socket: 0.38,
};
/** A player's own colours: indices into PEOPLE's tones from two draws of the seed (0 to 1 each), the role's shirt;
 *  `jeans`: the band's trousers' tones where its finish has its own (src/finishes.ts). */
export interface PersonColours { skin: number; hair: number; jeans: number; shirt: number; lip: number; iris: number; /** what they wear (src/wardrobe.ts): its cloths are the wardrobe's materials' */ outfit?: Outfit }
export const coloursOf = (tone: number, hairTone: number, shirt: number, fem = false, jeans: readonly number[] | null = null, outfit: Outfit | null = null): PersonColours => {
  const pick = (l: number[], u: number) => l[Math.min(l.length - 1, Math.floor(Math.max(0, Math.min(0.9999, u)) * l.length))];
  // (dark hair is likelier than light, whatever the skin: the first three tones take two thirds of the draws)
  const skin = pick(PEOPLE.skin, tone), eyes = (tone * 13.7 + hairTone * 5.3) % 1;
  return { iris: tone < 0.5 ? pick(PEOPLE.iris, eyes ** 1.5) : pick(PEOPLE.iris.slice(0, 2), eyes), skin, hair: pick(PEOPLE.hair, hairTone * hairTone), jeans: pick((jeans ?? PEOPLE.jeans) as number[], (tone * 7 + hairTone * 3) % 1), shirt, lip: new Color(skin).lerp(new Color(PEOPLE.lip), fem ? PEOPLE.lips.f : PEOPLE.lips.m).getHex(), ...(outfit ? { outfit } : {}) };
};

/** one colour mixed toward another by `k` (sRGB hex) */
const mix = (a: number, b: number, k: number): number => new Color(a).lerp(new Color(b), k).getHex();

/** A rebuilt player's materials in a room's light. `made`: a band's players share what they have alike (the eyes'
 *  whites, the boots, a skin or a pair of jeans two of them drew the same): hand every player's call the same map. */
export function personMaterials(lights: LightBuffer, room: Room, c: PersonColours, made: Map<string, MeshStandardNodeMaterial> = new Map(), shadows: ShadowSource | null = null): PersonMaterials {
  // (the band's light is held: src/shine.ts HOLD)
  const shiny = shinyByBeams(lights, room, shadows, true);
  // (`skin`: the light wraps round it, and each point's own tint, the head's paint, is on its colour)
  const of = (hex: number, rough: number, o: { metal?: number; both?: boolean; dim?: number; skin?: boolean } = {}) => {
    const key = `${hex}:${rough}:${o.metal ?? 0}:${o.both ? 1 : 0}:${o.dim ?? 1}:${o.skin ? 1 : 0}`, had = made.get(key);
    if (had) return had;
    const col = new Color(hex), k = PEOPLE.shade * (o.dim ?? 1), mat = new MeshStandardNodeMaterial({ color: hex, roughness: rough, metalness: o.metal ?? 0, side: o.both ? DoubleSide : undefined });
    made.set(key, mat);
    mat.emissiveNode = shiny({ albedo: o.skin ? vec3(col.r * k, col.g * k, col.b * k).mul(attribute("color", "vec3")) : [col.r * k, col.g * k, col.b * k], rough, metal: o.metal, tint: o.metal ? [col.r, col.g, col.b] : undefined, soft: o.skin ? PEOPLE.soft : 0, plain: rough >= PEOPLE.dull && !o.metal });
    return mat;
  };
  // (the wardrobe's: each garment's own cloth; an open layer, a hat and a shirt round the waist are seen from both
  // sides; bare legs are the skin's own material, as the arms are)
  const W = (c.outfit ?? PLAIN_OUTFIT).cloth, skin = of(c.skin, 0.62, { skin: true });
  const wardrobe = {
    over: of(W.over[0], W.over[1], { both: true }), bottom: W.bottom ? of(W.bottom[0], W.bottom[1]) : of(c.jeans, 0.82), legs: c.outfit?.legs === "tights" ? of(...PEOPLE.tights) : skin,
    hat: of(W.hat[0], W.hat[1], { both: true }), shoe: of(W.shoes[0], W.shoes[1]), rubber: of(...PEOPLE.rubber), shades: of(...PEOPLE.lens), gold: of(PEOPLE.gold[0], PEOPLE.gold[1], { metal: 1 }),
    accent: of(W.scarf[0], W.scarf[1], { both: true }), waist: of(W.waist[0], W.waist[1], { both: true }),
  };
  return {
    ...wardrobe,
    skin, shirt: of(c.shirt, 0.92), jeans: of(c.jeans, 0.82), boot: of(PEOPLE.boot, 0.36), belt: of(PEOPLE.belt, 0.62), hair: of(c.hair, 0.72),
    eye: of(PEOPLE.eye, 0.2), iris: of(c.iris, 0.22), white: of(PEOPLE.white, 0.4, { dim: PEOPLE.socket }), brow: of(c.hair, 0.8, { dim: PEOPLE.brow }), lip: of(c.lip, 0.5, { skin: true }), mouth: of(PEOPLE.mouth, 0.9), strap: of(PEOPLE.strap, 0.5, { both: true }), metal: of(PEOPLE.metal, 0.3, { metal: 1 }), stick: of(PEOPLE.stick, 0.55),
    nail: of(mix(c.skin, PEOPLE.nail, PEOPLE.nails), 0.3), trim: of(c.shirt, 0.92, { dim: PEOPLE.trim }), stitch: of(mix(c.jeans, PEOPLE.thread, PEOPLE.threads), 0.85), sole: of(PEOPLE.sole, 0.7),
  };
}
