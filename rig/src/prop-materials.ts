// What the stage's rebuilt objects are made of, in the show's own light (src/shine.ts): each material a surface (its
// colour or its painted picture, how rough, whether a metal) lit by the cones of a light buffer. Two switches for
// judging what each layer buys: `shine` off lights them matte, as everything was; `textures` off paints them one flat
// colour each.
//
// A piece's finish is this table and the pictures it names (src/prop-textures.ts): another finish (the owner's idea
// for later, 2026-11-20: "different textures/designs for different genres of music") is another table.
import { Color, DoubleSide } from "three";
import { MeshStandardNodeMaterial, MeshBasicNodeMaterial } from "three/webgpu";
import { texture, uv, vec3 } from "three/tsl";
import { litByBeams, shinyByBeams, type Room } from "./shine";
import type { ShadowSource } from "./shadows";
import type { Finish } from "./finishes";
import type { LightBuffer } from "./lights";
import type { KitDetailMaterials } from "./kit-detail";
import type { SetDetailMaterials } from "./set-detail";
import type { PropTextures } from "./prop-textures";
import type { KitMaterials } from "./kit-model";
import type { StageMaterials } from "./stage";

export interface PropLook { shine: boolean; textures: boolean }
type RGB = [number, number, number];
interface Stuff {
  /** its colour under white light (linear) */
  albedo: RGB; map?: keyof PropTextures; rough: number; metal?: number;
  /** a metal's colour; `tintMap`: from the map */
  tint?: RGB; tintMap?: boolean; lathe?: number;
  /** the map's alpha is how much of it is there (the strings' sheet): matte, seen from both sides */
  alpha?: boolean;
  /** a light of its own, as bright as this in the dark (an amp's pilot light) */
  glow?: RGB;
}
export type PropMaterials = KitDetailMaterials & SetDetailMaterials;

/** What each of the rebuilt objects' materials is. */
export const PROP_STUFF: Record<keyof PropMaterials, Stuff> = {
  // the kit
  wrap: { albedo: [0.3, 0.03, 0.036], map: "wrap", rough: 0.2 },
  batter: { albedo: [0.62, 0.6, 0.55], map: "head", rough: 0.7 },
  reso: { albedo: [0.05, 0.05, 0.056], rough: 0.2 },
  front: { albedo: [0.012, 0.012, 0.014], map: "front", rough: 0.3 },
  cymbal: { albedo: [0.5, 0.36, 0.14], map: "cymbal", rough: 0.2, metal: 1, tint: [0.82, 0.6, 0.3], tintMap: true, lathe: 0.46 },
  vinyl: { albedo: [0.028, 0.028, 0.03], rough: 0.45 },
  felt: { albedo: [0.5, 0.48, 0.42], rough: 1 },
  wood: { albedo: [0.5, 0.35, 0.18], rough: 0.6 },
  rug: { albedo: [0.07, 0.012, 0.014], map: "rug", rough: 1 },
  cable: { albedo: [0.02, 0.02, 0.02], rough: 0.6 },
  paper: { albedo: [0.6, 0.6, 0.56], map: "paper", rough: 0.95 },
  plastic: { albedo: [0.1, 0.22, 0.36], rough: 0.22 },
  cloth: { albedo: [0.03, 0.03, 0.035], rough: 0.95 },
  // shared: the hardware, lacquered black, rubber
  chrome: { albedo: [0.3, 0.3, 0.32], rough: 0.22, metal: 1, tint: [0.62, 0.63, 0.66] },
  black: { albedo: [0.012, 0.012, 0.014], rough: 0.24 },
  rubber: { albedo: [0.03, 0.03, 0.03], rough: 0.9 },
  // the guitars
  burst: { albedo: [0.32, 0.045, 0.03], map: "burst", rough: 0.2 },
  bassBody: { albedo: [0.012, 0.012, 0.014], rough: 0.2 },
  neck: { albedo: [0.5, 0.33, 0.13], rough: 0.3 },
  fretboard: { albedo: [0.05, 0.03, 0.022], rough: 0.65 },
  plate: { albedo: [0.6, 0.58, 0.53], rough: 0.3 },
  pearl: { albedo: [0.68, 0.66, 0.6], rough: 0.35 },
  strings: { albedo: [0.55, 0.55, 0.57], map: "strings", rough: 0.6, alpha: true },
  bassStrings: { albedo: [0.55, 0.55, 0.57], map: "bassStrings", rough: 0.6, alpha: true },
  // the amps (`tolex`: what else is covered in it, the PA, the wedges, a stand's foot; `ampCover`: an amp's own)
  tolex: { albedo: [0.016, 0.016, 0.018], rough: 0.55 },
  ampCover: { albedo: [0.016, 0.016, 0.018], rough: 0.55 },
  grille: { albedo: [0.03, 0.03, 0.032], map: "grille", rough: 0.95 },
  weave: { albedo: [0.03, 0.03, 0.032], map: "weave", rough: 0.95 },
  mesh: { albedo: [0.02, 0.02, 0.022], map: "mesh", rough: 0.45 },
  piping: { albedo: [0.6, 0.58, 0.52], rough: 0.5 },
  panel: { albedo: [0.03, 0.03, 0.032], map: "panel", rough: 0.35 },
  knob: { albedo: [0.018, 0.018, 0.02], rough: 0.25 },
  glow: { albedo: [1, 0.1, 0.04], rough: 1, glow: [5, 0.5, 0.2] },
  // the decks, the keyboards, the grand (a keyboard's case, a grand's and the booth's body: as the black and the
  // covering they were cut from, without a finish)
  keysCase: { albedo: [0.012, 0.012, 0.014], rough: 0.24 },
  grandCase: { albedo: [0.012, 0.012, 0.014], rough: 0.24 },
  boothBody: { albedo: [0.016, 0.016, 0.018], rough: 0.55 },
  deck: { albedo: [0.25, 0.25, 0.27], map: "deck", rough: 0.9 },
  skirt: { albedo: [0.02, 0.02, 0.022], map: "skirt", rough: 1 },
  tape: { albedo: [0.55, 0.62, 0.16], rough: 0.8 },
  keys76: { albedo: [0.55, 0.53, 0.49], map: "keys76", rough: 0.5 },
  keys61: { albedo: [0.55, 0.53, 0.49], map: "keys61", rough: 0.5 },
  keys88: { albedo: [0.55, 0.53, 0.49], map: "keys88", rough: 0.5 },
  lcd: { albedo: [0.1, 0.3, 0.5], rough: 1, glow: [0.16, 0.5, 0.95] },
  harp: { albedo: [0.4, 0.28, 0.1], map: "harp", rough: 0.35 },
  gold: { albedo: [0.5, 0.36, 0.14], rough: 0.28, metal: 1, tint: [0.86, 0.66, 0.3] },
  redfelt: { albedo: [0.4, 0.02, 0.02], rough: 1 },
  steel: { albedo: [0.2, 0.2, 0.22], rough: 0.42, metal: 1, tint: [0.48, 0.49, 0.52] },
};

const hex = (c: RGB) => new Color().setRGB(c[0], c[1], c[2]).getHex();

/** What each material is in a finish (src/finishes.ts): the table itself without one; with one, the bass's body, an
 *  amp's covering and piping, a keyboard's case, a grand's, the booth's body, and the colours the rug, the cloth and
 *  the panel are drawn in without their pictures. (The pictures themselves are the finish's too: prop-textures.ts.) */
export function finished(finish: Finish | null): typeof PROP_STUFF {
  if (!finish) return PROP_STUFF;
  const A = finish.amp;
  return {
    ...PROP_STUFF,
    bassBody: { ...PROP_STUFF.bassBody, albedo: finish.bass },
    ampCover: { ...PROP_STUFF.ampCover, albedo: A.cover, rough: A.rough },
    piping: { ...PROP_STUFF.piping, albedo: A.piping },
    grille: { ...PROP_STUFF.grille, albedo: A.cloth.flat }, weave: { ...PROP_STUFF.weave, albedo: A.cloth.flat },
    panel: { ...PROP_STUFF.panel, albedo: A.panel.flat },
    keysCase: { ...PROP_STUFF.keysCase, albedo: finish.keys.body, rough: finish.keys.rough },
    grandCase: { ...PROP_STUFF.grandCase, albedo: finish.grand.body, rough: finish.grand.rough },
    rug: { ...PROP_STUFF.rug, albedo: finish.rug.flat },
    boothBody: { ...PROP_STUFF.boothBody, albedo: finish.booth },
  };
}

/** The rebuilt objects' materials in a room's light; `shadows`: the lamps' maps, where the band casts; `finish`: the
 *  band's (src/finishes.ts, `finished`; the kit's lacquer, the guitar's face, the rug, the cloth and the panel are
 *  its pictures, `tex`). */
export function propMaterials(lights: LightBuffer, room: Room, tex: PropTextures, look: PropLook, shadows: ShadowSource | null = null, finish: Finish | null = null): PropMaterials {
  // (the gear's light is held as the players' is: src/shine.ts HOLD)
  const matte = litByBeams(lights, shadows, room), shiny = shinyByBeams(lights, room, shadows, true);
  const stuff = finished(finish);
  const make = (s: Stuff) => {
    if (s.glow) { const m = new MeshBasicNodeMaterial(); m.color = new Color(s.glow[0], s.glow[1], s.glow[2]); return m; }
    const sampled = s.map && (look.textures || s.alpha) ? texture(tex[s.map], uv()) : null;
    const picture = sampled && look.textures ? sampled.rgb : null;
    const flat = vec3(s.albedo[0], s.albedo[1], s.albedo[2]);
    // a metal with no highlight to give is drawn by its colour, as the old kit's metal was
    const colour = s.tintMap && picture ? picture : picture && !s.metal ? picture : flat;
    const mat = new MeshStandardNodeMaterial({ color: hex(s.albedo), roughness: s.rough, metalness: s.metal ?? 0 });
    mat.emissiveNode = look.shine && !s.alpha
      ? shiny({ albedo: colour, rough: s.rough, metal: s.metal, tint: s.tintMap && picture ? picture : s.tint, lathe: s.lathe })
      : matte(colour);
    if (s.alpha && sampled) { mat.opacityNode = sampled.a; mat.transparent = true; mat.depthWrite = false; mat.side = DoubleSide; }
    return mat;
  };
  return Object.fromEntries((Object.keys(stuff) as (keyof PropMaterials)[]).map((k) => [k, make(stuff[k])])) as unknown as PropMaterials;
}

/** The set as it is in the show today: its materials, matte in the beams (src/scene.ts stageMaterials, by src/stage.ts
 *  STAGE_SURFACES' numbers). */
export function stageMaterialsToday(lights: LightBuffer, surfaces: Record<keyof StageMaterials, { albedo: RGB; colour: number; rough?: number; metal?: number; both?: boolean }>, shadows: ShadowSource | null = null): StageMaterials {
  const matte = litByBeams(lights, shadows);
  return Object.fromEntries((Object.keys(surfaces) as (keyof StageMaterials)[]).map((k) => {
    const s = surfaces[k];
    const mat = new MeshStandardNodeMaterial({ color: s.colour, roughness: s.rough ?? 0.8, metalness: s.metal ?? 0, side: s.both ? DoubleSide : undefined });
    mat.emissiveNode = matte(vec3(s.albedo[0], s.albedo[1], s.albedo[2]));
    return [k, mat];
  })) as unknown as StageMaterials;
}
/** The kit's seven of them (src/kit-model.ts). */
export const kitMaterialsToday = (lights: LightBuffer, surfaces: Parameters<typeof stageMaterialsToday>[1]): KitMaterials => stageMaterialsToday(lights, surfaces);
