// What a page that draws the show's objects outside the show needs of the show (the band page; the props page has
// its own of the same): the show's light written as a few lamps into its light buffer, the band's materials in that
// light, and the show's picture: its tone map, its soft bloom, its edge smoothing. So what is judged on the page is
// what the show draws, lamp for lamp and material for material. And the show's real shadows (src/shadows.ts): a
// page's own lamps cast them, all of them (a page has four, the maps six slots).
import { Color, NeutralToneMapping, Vector3, type PerspectiveCamera, type Scene } from "three";
import * as WEBGPU from "three/webgpu";
import { MeshStandardNodeMaterial, PostProcessing, type WebGPURenderer } from "three/webgpu";
import { pass, vec3 } from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { litByBeams, roomGlow, type Room } from "./shine";
import type { LightBuffer } from "./lights";
import { BLOOM_SETTINGS } from "./render";
import { CLOTHES, BAND_COLOURS, type BandMaterials } from "./band-rig";
import type { FigureMaterials } from "./figure-model";
import type { Role, StageMaterials } from "./stage";
import type { ShadowMaps, ShadowSource, Lamps, MapRenderer, MapScene } from "./shadows";

// three 0.187 renamed PostProcessing to RenderPipeline; the typings (0.182) only know the old name (as src/main.ts)
const RenderPipeline: typeof PostProcessing = (WEBGPU as unknown as { RenderPipeline?: typeof PostProcessing }).RenderPipeline ?? PostProcessing;
type V3 = [number, number, number];

/** A lamp: where it hangs, what it is aimed at, its cone's half angle (degrees) and soft edge, its colour, and the
 *  light it lands on its aim with. */
export interface Lamp { pos: V3; aim: V3; half: number; edge: number; colour: V3; e: number }

const A = new Vector3(), D = new Vector3();
/** Lamps into the show's light buffer, as its heads are written (a cone's apex, its half angle and edge, its
 *  radiance), and the room's glow from them. */
export function writeLamps(lights: LightBuffer, room: Room, lamps: readonly Lamp[]): void {
  lamps.forEach((l, i) => {
    A.set(...l.pos); D.set(...l.aim).sub(A);
    const dist = D.length(), k = l.e * (dist * dist + 1), b = i * 3;
    D.normalize();
    lights.data[b].set(l.pos[0], l.pos[1], l.pos[2], Math.tan((l.half * Math.PI) / 180));
    lights.data[b + 1].set(D.x, D.y, D.z, l.edge);
    lights.data[b + 2].set(l.colour[0] * k, l.colour[1] * k, l.colour[2] * k, 0);
  });
  lights.countNode.value = lamps.length;
  roomGlow(lights, room);
}

/** Plain white light over a whole stage (the band's platform is 13.6 m across): a warm key from the house's left, a
 *  cool rim from upstage, a fill from the right, a wash from above. */
export const STAGE_LAMPS: Lamp[] = [
  { pos: [-11, 14, 17], aim: [0, 1, -4.6], half: 30, edge: 0.4, colour: [1, 0.93, 0.84], e: 4.2 },
  { pos: [9, 11, -19], aim: [0, 1, -4.6], half: 32, edge: 0.4, colour: [0.72, 0.84, 1], e: 2.6 },
  { pos: [15, 4, 9], aim: [0, 1, -4.6], half: 34, edge: 0.4, colour: [1, 1, 1], e: 1.5 },
  { pos: [0, 16, -3], aim: [0, 0.5, -4.6], half: 34, edge: 0.4, colour: [1, 1, 1], e: 1.3 },
];

/** A matte material in the show's light: its colour (sRGB hex) at `shade` of it, as src/scene.ts litMaterial;
 *  `shadows`: the lamps' maps, for a surface the band's shadows fall on. */
export function litMatte(lights: LightBuffer, hex: number, rough = 0.8, metal = 0, shade = 1, shadows: ShadowSource | null = null): MeshStandardNodeMaterial {
  const c = new Color(hex), mat = new MeshStandardNodeMaterial({ color: hex, roughness: rough, metalness: metal });
  mat.emissiveNode = litByBeams(lights, shadows)(vec3(c.r * shade, c.g * shade, c.b * shade));
  return mat;
}

/** A page's lamps as the shadows read them (shadows.ts Lamps): every lamp the page wrote may cast. (The show's buffer
 *  counts the rig's own heads as the ones that may, and a page has no rig: its lamps are the ones it wrote.) */
export const pageLamps = (lights: LightBuffer): Lamps => ({ data: lights.data, get count() { return lights.lit; }, get lit() { return lights.lit; } });

/** A page's shadows for the frame about to be drawn: for the camera at `pos` looking at `at` with a field of `fov`
 *  degrees, which lamps cast (at once, no fade: a page's lamps never change) and their maps drawn. Before the
 *  picture, after the players are posed. */
export function castPage(shadows: ShadowMaps, lamps: Lamps, renderer: MapRenderer, scene: MapScene, pos: readonly number[], at: readonly number[], fov: number): void {
  shadows.look(pos, at, fov);
  shadows.frame(lamps, 0, true);
  shadows.render(renderer, scene, lamps);
}

/** The band's materials in the show's light, as the show has them (src/scene.ts bandMaterials: one material a
 *  colour, the figures a little darker than the gear). */
export function litBandMaterials(lights: LightBuffer, set: StageMaterials, shade = 0.85, shadows: ShadowSource | null = null): BandMaterials {
  const cache = new Map<string, MeshStandardNodeMaterial>();
  const of = (hex: number, rough: number, metal = 0) => { const key = `${hex}/${rough}/${metal}`; let m = cache.get(key); if (!m) cache.set(key, (m = litMatte(lights, hex, rough, metal, shade, shadows))); return m; };
  const figure = (role: Role): FigureMaterials => { const [shirt, pants, hair] = CLOTHES[role]; return { shirt: of(shirt, 0.85), skin: of(BAND_COLOURS.skin, 0.7), pants: of(pants, 0.9), shoe: of(BAND_COLOURS.shoe, 0.6), hair: of(hair, 0.9), stick: of(BAND_COLOURS.stick, 0.55) }; };
  const guitar = (bass: boolean) => ({ body: of(bass ? BAND_COLOURS.bass : BAND_COLOURS.guitar, 0.3, 0.1), wood: of(BAND_COLOURS.wood, 0.6), light: of(BAND_COLOURS.light, 0.5) });
  return { set, figure, guitar };
}

/** The show's picture for a page: the scene through the show's soft bloom and its tone map, its edges smoothed
 *  (four samples a pixel) unless `aa` is false. `build` again when `aa` changes. */
export function pagePicture(renderer: WebGPURenderer, scene: Scene, camera: PerspectiveCamera): { build(aa: boolean): void; render(): void } {
  renderer.toneMapping = NeutralToneMapping;
  const post = new RenderPipeline(renderer);
  return {
    build(aa: boolean) {
      const scenePass = (pass as unknown as (s: Scene, c: PerspectiveCamera, o?: { samples: number }) => ReturnType<typeof pass>)(scene, camera, { samples: aa ? 4 : 0 });
      const colour = scenePass.getTextureNode(), bs = BLOOM_SETTINGS.soft;
      const glow = bloom(colour, 0.5, bs.radius, bs.threshold);
      (glow as unknown as { smoothWidth: { value: number } }).smoothWidth.value = bs.knee;
      post.outputNode = colour.add(glow);
      post.needsUpdate = true;
    },
    render() { post.render(); },
  };
}
