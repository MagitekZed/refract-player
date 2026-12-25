// The props page (rig/props.html): one of the stage's objects on its own, as it is in the show today against as it is
// rebuilt, to judge before it goes into the show (the fidelity pass, 2026-11-19; the owner: "the goal to make them look
// more realistic and detailed"; the pilot was the drum kit, then the guitars and the amps). Lit by the show's own light
// (src/shine.ts: cones in a light buffer, read by the same materials the show draws them with), either a few plain
// white lamps or a show's moving coloured beams with a follow spot; drawn through the show's tone map and bloom, at the
// show's one pixel a pixel with its edges smoothed (`aa=0`: without), because that is how the show draws.
//   /props.html?object=kit|guitar|bass|amps|keys|piano|stage|pa|booth&piece=new|old&light=plain|show&view=turn|close|wide|near
//               &shine=0&tex=0&dress=0&fine=auto|on|off&spin=1&move=1&freeze=1&aa=0&t=<seconds>
import { PerspectiveCamera, Scene, Color, Mesh, HemisphereLight, PlaneGeometry, Group, Vector3, Matrix4, NeutralToneMapping, RepeatWrapping } from "three";
import * as WEBGPU from "three/webgpu";
import { WebGPURenderer, PostProcessing, MeshStandardNodeMaterial } from "three/webgpu";
import { pass, texture, uv, vec2, vec3 } from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { LightBuffer } from "./lights";
import { litByBeams, newRoom, roomGlow } from "./shine";
import { buildKit, poseKit, type KitModel } from "./kit-model";
import { buildKitDetail } from "./kit-detail";
import { buildSetDetail, guitarDetail } from "./set-detail";
import { propTextures, rugShadows } from "./prop-textures";
import { propMaterials, stageMaterialsToday, type PropMaterials } from "./prop-materials";
import { STAGE_SURFACES, buildStage, type Gear, type GearKind, type StageSet, type Band } from "./stage";
import { guitarModel, BAND_COLOURS } from "./band-rig";
import { CLOSE } from "./band-cameras";
import { BLOOM_SETTINGS } from "./render";
import { fineFrom } from "./prop-geo";
import type { Pose } from "./drummer";

// three 0.187 renamed PostProcessing to RenderPipeline; the typings (0.182) only know the old name (as src/main.ts)
const RenderPipeline: typeof PostProcessing = (WEBGPU as unknown as { RenderPipeline?: typeof PostProcessing }).RenderPipeline ?? PostProcessing;
type V3 = [number, number, number];
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
const info = $("info");

// ---- the room: a dark stage deck, the show's faint fill, the show's light buffer

const canvas = $<HTMLCanvasElement>("view");
const renderer = new WebGPURenderer({ canvas, antialias: false });
await renderer.init();
renderer.setPixelRatio(1);
renderer.toneMapping = NeutralToneMapping;
const scene = new Scene();
scene.background = new Color(0, 0, 0);
scene.add(new HemisphereLight(0x303848, 0x000000, 0.5));
const camera = new PerspectiveCamera(40, 1, 0.05, 200);
const controls = new OrbitControls(camera, canvas);
const lights = new LightBuffer(), room = newRoom();
const matte = litByBeams(lights);
const stage = new Group();
scene.add(stage);
const tex = propTextures();
tex.deck.wrapS = tex.deck.wrapT = RepeatWrapping;
const deckMat = new MeshStandardNodeMaterial({ color: 0x2c2c30, roughness: 0.92 });
deckMat.emissiveNode = matte(texture(tex.deck, uv().mul(vec2(7.5, 5.8))).rgb);
scene.add(new Mesh(new PlaneGeometry(18, 14).rotateX(-Math.PI / 2), deckMat));
const todayMats = stageMaterialsToday(lights, STAGE_SURFACES);

// ---- the objects: each as it is today and as it is rebuilt, its middle, its four views

type View = { pos: V3; look: V3; fov: number };
type Views = Record<"turn" | "close" | "wide" | "near", View>;
/** An object as built: what is drawn, each piece's small detail and the piece's middle, what moves. */
interface Built { group: Group; fines: { fine: { visible: boolean }; at: V3 }[]; triangles: number; fineTriangles: number; dress?: Group; pose?: (p: Pose | null) => void }
interface Thing { name: string; today: string; centre: V3; views: Views; old: () => { group: Group; pose?: (p: Pose | null) => void }; rebuilt: (M: PropMaterials) => Built }
type ObjectId = "kit" | "guitar" | "bass" | "amps" | "keys" | "piano" | "stage" | "pa" | "booth";
const OBJECTS: readonly ObjectId[] = ["kit", "guitar", "bass", "amps", "keys", "piano", "stage", "pa", "booth"];

// the house's wide camera (rig/scenes/house.json: [0, 6, 32] looking at [0, 5.5, -4], 48 degrees) as a piece on a fast
// song's riser has it (the riser's top 1.1 m up, the piece 7.8 m upstage)
const WIDE: View = { pos: [0, 4.9, 39.8], look: [0, 4.4, 3.8], fov: 48 };
const band: Band = { layout: "mid", electronic: false, riser: false, members: [] };
const gear = (kind: GearKind, x: number, yaw = 0, z = 0, more: Partial<Gear> = {}): Gear => ({ kind, at: [x, 0, z], yaw, foot: [0.5, 0.5], ...more });
const setOf = (items: Gear[], marks: StageSet["marks"] = {}): StageSet => ({ items, marks, band });
/** some of the set's pieces as an object: as src/stage.ts draws them today, and rebuilt (src/set-detail.ts) */
const setThing = (name: string, today: string, set: StageSet, centre: V3, views: Views): Thing => ({
  name, today, centre, views,
  old: () => ({ group: buildStage(set, todayMats) }),
  rebuilt: (M) => { const b = buildSetDetail(set, M); return { group: b.group, fines: b.pieces, triangles: b.triangles.coarse + b.triangles.fine, fineTriangles: b.triangles.fine }; },
});
/** a guitar as a player holds it (src/performer.ts GUITAR: the neck up to the player's left), beside the one on its stand */
const HELD = new Matrix4().makeBasis(new Vector3(0.9, 0.42, 0.16).normalize(), new Vector3(-0.42, 0.9, 0.02).normalize(), new Vector3(-0.14, -0.08, 0.98).normalize()).setPosition(1.15, 1.02, 0.1);
const guitarThing = (bass: boolean): Thing => {
  const set = setOf([gear(bass ? "bass-guitar" : "guitar", 0)]);
  return {
    name: bass ? "Bass" : "Guitar", today: "as it is today: a few boxes and discs, matte (on its stand, and as a player holds it)", centre: [0.5, 0.8, 0],
    views: { turn: { pos: [1.9, 1.35, 2.6], look: [0.55, 0.8, 0], fov: 36 }, close: { pos: [-1.9, 1.8, 5.1], look: [0.6, 0.9, 0.2], fov: CLOSE.guitar.fov }, wide: WIDE, near: { pos: [1.0, 1.15, 1.25], look: [0.75, 0.9, 0.05], fov: 36 } },
    old: () => {
      const group = new Group();
      group.add(buildStage(set, todayMats));
      const held = guitarModel(bass, { body: bass ? todayMatOf(BAND_COLOURS.bass, 0.3) : todayMatOf(BAND_COLOURS.guitar, 0.3), wood: todayMatOf(BAND_COLOURS.wood, 0.6), light: todayMatOf(BAND_COLOURS.light, 0.5) });
      held.matrix.copy(HELD); group.add(held);
      return { group };
    },
    rebuilt: (M) => {
      const built = buildSetDetail(set, M), held = guitarDetail(M, bass);
      held.matrix.copy(HELD); built.group.add(held);
      return { group: built.group, fines: [...built.pieces, { fine: held.userData.fine, at: [1.15, 1.0, 0.1] as V3 }], triangles: built.triangles.coarse + built.triangles.fine + held.userData.triangles, fineTriangles: built.triangles.fine };
    },
  };
};
/** a held guitar's material as the show has it today: its colour, matte in the beams (src/scene.ts bandMaterials) */
function todayMatOf(hex: number, rough: number): MeshStandardNodeMaterial {
  const c = new Color(hex), mat = new MeshStandardNodeMaterial({ color: hex, roughness: rough });
  mat.emissiveNode = matte(vec3(c.r * 0.85, c.g * 0.85, c.b * 0.85));
  return mat;
}
const AMPS = setOf([gear("combo", -2.3), gear("half-stack", -1.35), gear("stack", -0.35), gear("bass-combo", 0.6), gear("bass-rig", 1.45), gear("wedge", 2.4, 0, 0.3), gear("wedge", 3.25, Math.PI, 0.3), gear("monitor", 4.0)]);
const THINGS: Record<ObjectId, Thing> = {
  kit: {
    name: "Drum kit", today: "as it is today: 7 flat colours, matte", centre: [0, 0.8, 0.4],
    views: { turn: { pos: [2.6, 1.9, 3.5], look: [0, 0.75, 0.35], fov: 36 }, close: { pos: CLOSE.drums.pos, look: CLOSE.drums.look, fov: CLOSE.drums.fov }, wide: WIDE, near: { pos: [1.15, 1.3, 2.0], look: [0.1, 0.8, 0.5], fov: 36 } },
    old: () => { const k = buildKit(todayMats); return { group: k.group, pose: (p) => poseKit(k, p) }; },
    rebuilt: (M) => {
      const k = buildKitDetail(M, { dress: state.dress });
      rugShadows(tex.rug, k.shadows);
      const t = k.triangles;
      return { group: k.group, fines: [{ fine: k.fine, at: [0, 0.8, 0.4] }], triangles: t.coarse + t.fine + t.moving + t.dress, fineTriangles: t.fine, dress: k.dress, pose: (p) => poseKit(k as KitModel, p) };
    },
  },
  guitar: guitarThing(false),
  bass: guitarThing(true),
  amps: setThing("Amps and wedges", "as they are today: boxes, matte (a combo, a half stack, a stack, a bass combo, a bass rig, a wedge from the house and from its player, a side fill)", AMPS, [0.85, 0.8, 0],
    { turn: { pos: [4.2, 2.3, 6.4], look: [0.85, 0.75, 0], fov: 36 }, close: { pos: [-1.6, 1.8, 5.2], look: [0.3, 0.8, 0], fov: 34 }, wide: WIDE, near: { pos: [0.1, 1.25, 2.5], look: [-0.75, 0.85, 0], fov: 36 } }),
  // (a keyboard's keys are toward its player, upstage of it: seen from there, and from the house in the show's shots)
  keys: setThing("Keys and synth", "as they are today: a box with a white strip on crossed rods (a keyboard, and a synth's two)", setOf([gear("keys", -0.85), gear("synth", 0.85)]), [0, 0.9, 0],
    { turn: { pos: [-2.3, 2.0, -3.0], look: [0, 0.85, 0], fov: 36 }, close: { pos: [-2.4, 1.8, 4.2], look: [0.3, 0.9, 0], fov: 34 }, wide: WIDE, near: { pos: [-1.0, 1.55, -1.25], look: [-0.8, 0.95, 0], fov: 36 } }),
  piano: setThing("Grand piano", "as it is today: an extruded slab with a flat lid, a white strip for its keys, a block for its bench", setOf([gear("grand", 0, -0.35)]), [0, 0.9, 0],
    { turn: { pos: [2.8, 2.3, 4.6], look: [0, 0.9, 0], fov: 36 }, close: { pos: [1.2, 1.7, 4.4], look: [-0.5, 0.95, 0], fov: 34 }, wide: WIDE, near: { pos: [-2.3, 1.55, 0.6], look: [-0.9, 0.8, -0.2], fov: 36 } }),
  stage: setThing("Deck, mic stands, stool", "as they are today: a box with a lid, rods and discs (a deck, a mic on its stand, a boom, a stool)",
    setOf([gear("platform", 0, 0, 0, { size: [5, 0.5, 3.2] }), gear("mic", -1.2, 0, 0.45, { at: [-1.2, 0.5, 0.45] }), gear("boom", 0.2, 0.2, 0.5, { at: [0.2, 0.5, 0.5], aim: [-0.3, 1.0, -0.35] }), gear("stool", 1.3, 0, 0, { at: [1.3, 0.5, 0] })], { vocals: { at: [-1.2, 0.5, 0.08], yaw: 0 } }), [0, 1.0, 0.2],
    { turn: { pos: [3.4, 2.6, 5.4], look: [0, 0.95, 0.2], fov: 36 }, close: { pos: [-3.1, 2.0, 5.5], look: [-1.2, 1.4, 0.4], fov: 34 }, wide: WIDE, near: { pos: [-0.4, 1.9, 2.0], look: [-1.1, 1.3, 0.4], fov: 36 } }),
  // (a flown array hangs 10.6 m over its foot: its foot is put under the page's floor, so its boxes are in the lamps)
  pa: setThing("PA and subs", "as they are today: boxes on rods (a flown line array, a stack of subs)", setOf([gear("pa", -1.3, 0.2, 0, { at: [-1.3, -6.6, 0], n: 10 }), gear("subs", 1.6, 0, 0, { n: 2 })]), [0, 2.2, 0],
    { turn: { pos: [5.5, 3.4, 8.5], look: [0, 2.2, 0], fov: 36 }, close: { pos: [-4.5, 1.8, 7.5], look: [-0.6, 2.3, 0], fov: 34 }, wide: WIDE, near: { pos: [0.6, 2.6, 3.4], look: [-1.3, 2.4, 0.2], fov: 36 } }),
  booth: setThing("DJ booth", "as it is today: a table and five boxes (its LED screen and the gear's lights are the show's to draw)", setOf([gear("booth-riser", 0, 0, 0, { size: [4.8, 1.0, 3.2] }), gear("booth", 0, 0, 0.62, { at: [0, 1.0, 0.62] })]), [0, 1.7, 0.5],
    { turn: { pos: [3.4, 3.2, 5.6], look: [0, 1.7, 0.4], fov: 36 }, close: { pos: [3.6, 4.0, 8.7], look: [0, 2.3, 0.6], fov: 32 }, wide: WIDE, near: { pos: [-1.3, 3.0, -0.9], look: [0, 2.05, 0.55], fov: 36 } }),
};

interface State { object: ObjectId; piece: "new" | "old"; shine: boolean; tex: boolean; dress: boolean; fine: "auto" | "on" | "off"; light: "plain" | "show"; view: keyof Views; spin: boolean; move: boolean; freeze: boolean; aa: boolean }
const flag = (k: string, d: boolean) => (params.get(k) === "1" ? true : params.get(k) === "0" ? false : d);
const one = <T extends string>(k: string, of: readonly T[], d: T): T => (of.includes(params.get(k) as T) ? (params.get(k) as T) : d);
const state: State = {
  object: one("object", OBJECTS, "kit"), piece: one("piece", ["new", "old"], "new"), shine: flag("shine", true), tex: flag("tex", true), dress: flag("dress", true), fine: one("fine", ["auto", "on", "off"], "auto"),
  light: one("light", ["plain", "show"], "plain"), view: one("view", ["turn", "close", "wide", "near"], "turn"), spin: flag("spin", false), move: flag("move", false), freeze: flag("freeze", false), aa: flag("aa", true),
};

let now: { thing: Thing; old: ReturnType<Thing["old"]>; built: Built } | null = null;
const dispose = (g: Group) => g.traverse((o) => { const m = o as Mesh; if (m.isMesh) m.geometry.dispose(); });
/** The object in hand, built both ways (again when a layer's switch changes what it is made of). */
function rebuild(): void {
  if (now) { stage.remove(now.old.group, now.built.group); dispose(now.old.group); dispose(now.built.group); }
  const thing = THINGS[state.object];
  now = { thing, old: thing.old(), built: thing.rebuilt(propMaterials(lights, room, tex, { shine: state.shine, textures: state.tex })) };
  stage.add(now.old.group, now.built.group);
  show();
}
function show(): void {
  if (!now) return;
  now.built.group.visible = state.piece === "new";
  now.old.group.visible = state.piece === "old";
  if (now.built.dress) now.built.dress.visible = state.dress;
}

// ---- the views. The small detail goes by the view as picked: a view is a shot, and looking round or zooming inside
// it is the shot's own move, which never pops the detail in or out (src/prop-geo.ts fineFrom)

let viewStart: V3 = [0, 0, 0];
function setView(name: keyof Views): void {
  const v = THINGS[state.object].views[name] ?? THINGS[state.object].views.turn;
  viewStart = [...v.pos];
  camera.position.set(...v.pos); camera.fov = v.fov; camera.lookAt(...v.look); camera.updateProjectionMatrix();
  controls.target.set(...v.look); controls.update();
}

// ---- the light: lamps written into the show's buffer as its heads are (a cone's apex, its half angle and soft
// edge, its radiance), each given as the light it lands on its aim with

interface Lamp { pos: V3; aim: V3; half: number; edge: number; colour: V3; e: number }
const A = new Vector3(), D = new Vector3();
function write(lamps: Lamp[]): void {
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
const WARM: V3 = [1, 0.93, 0.84], COOL: V3 = [0.72, 0.84, 1];
const PLAIN: Lamp[] = [
  { pos: [-5, 7, 8], aim: [0, 0.7, 0.4], half: 20, edge: 0.5, colour: WARM, e: 3.4 },
  { pos: [4, 6, -7], aim: [0, 0.8, 0.3], half: 22, edge: 0.5, colour: COOL, e: 2.6 },
  { pos: [7, 2.5, 5], aim: [0, 0.7, 0.4], half: 25, edge: 0.5, colour: [1, 1, 1], e: 1.0 },
  { pos: [0, 9, 1], aim: [0, 0, 0.4], half: 18, edge: 0.5, colour: [1, 1, 1], e: 1.2 },
];
const PALETTE: V3[] = [[1, 0.08, 0.75], [0.08, 0.75, 1], [1, 0.55, 0.08], [0.15, 0.22, 1], [1, 0.07, 0.05], [0.2, 1, 0.45]];
/** A show's light on the object at t: four spots sweeping from a truss out front, two from behind, the band's follow
 *  spot (src/band-spots.ts: a warm white, 7 degrees), a wash from above and the LED wall's glow from upstage. */
function showLamps(t: number, c: V3): Lamp[] {
  const scene6 = Math.floor(t / 6), colour = (i: number) => PALETTE[(i + scene6) % PALETTE.length];
  const sweep = (i: number): V3 => [c[0] + Math.sin(t * 0.5 + i * 1.7) * 1.6, 0.6 + 0.4 * Math.sin(t * 0.37 + i), 0.4 + Math.cos(t * 0.43 + i * 2.1)];
  const out: Lamp[] = [];
  for (let i = 0; i < 4; i++) out.push({ pos: [-4.5 + 3 * i, 8, 7], aim: sweep(i), half: 5, edge: 0.75, colour: colour(i), e: 8 });
  for (let i = 0; i < 2; i++) out.push({ pos: [i ? 4 : -4, 7.5, -5], aim: sweep(i + 4), half: 7, edge: 0.75, colour: colour(i + 2), e: 7 });
  out.push({ pos: [1.5, 9, 20], aim: [c[0], 0.95, 0], half: 3.5, edge: 0.75, colour: [1, 0.9, 0.78], e: 5 });
  out.push({ pos: [0, 8.5, 2.5], aim: [c[0], 0, 0.4], half: 28, edge: 0.35, colour: [0.12, 0.18, 1], e: 1.6 });
  const wall = colour(3);
  for (const x of [-4, 4]) out.push({ pos: [x, 4, -5.5], aim: [x * 0.25, 1.5, 5], half: 55, edge: 0.15, colour: wall, e: 0.5 });
  return out;
}

// ---- the picture: the scene, the show's soft bloom over it, the show's tone map

const post = new RenderPipeline(renderer);
function buildPost(): void {
  const scenePass = (pass as unknown as (s: Scene, c: PerspectiveCamera, o?: { samples: number }) => ReturnType<typeof pass>)(scene, camera, state.aa ? { samples: 4 } : undefined);
  const colour = scenePass.getTextureNode();
  const bs = BLOOM_SETTINGS.soft;
  const glow = bloom(colour, 0.5, bs.radius, bs.threshold);
  (glow as unknown as { smoothWidth: { value: number } }).smoothWidth.value = bs.knee;
  post.outputNode = colour.add(glow);
  post.needsUpdate = true;
}
function resize(): void { const w = canvas.clientWidth, h = canvas.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix(); }
addEventListener("resize", resize);

// ---- the controls

const IDS: [string, keyof State][] = [["object", "object"], ["piece", "piece"], ["shine", "shine"], ["tex", "tex"], ["dress", "dress"], ["fine", "fine"], ["light", "light"], ["cam", "view"], ["spin", "spin"], ["move", "move"], ["freeze", "freeze"], ["aa", "aa"]];
const sync = () => { for (const [id, key] of IDS) { const el = $<HTMLInputElement | HTMLSelectElement>(id); if (el instanceof HTMLInputElement) el.checked = state[key] as boolean; else el.value = state[key] as string; } };
const AFTER: Partial<Record<keyof State, () => void>> = { object: () => { rebuild(); setView(state.view); }, piece: show, shine: rebuild, tex: rebuild, dress: show, view: () => setView(state.view), aa: buildPost };
for (const [id, key] of IDS) {
  const el = $<HTMLInputElement | HTMLSelectElement>(id);
  el.onchange = () => { (state[key] as unknown) = el instanceof HTMLInputElement ? el.checked : el.value; AFTER[key]?.(); el.blur(); };
}
sync();
// O: the build as it is today against the rebuilt one (the player's compare key)
addEventListener("keydown", (e) => { if (e.code === "KeyO" && document.activeElement?.tagName !== "INPUT") { state.piece = state.piece === "new" ? "old" : "new"; sync(); show(); } });

rebuild();
setView(state.view);
resize();
buildPost();

// ---- each frame

/** A kit played with nobody at it: a kick on one and three, the hi-hat on the eighths, a crash every other bar. */
function played(t: number): Pose {
  const beat = t * 2, pulse = (phase: number, up: number, down: number) => (phase < up ? phase / up : Math.max(0, 1 - (phase - up) / down));
  const ring = (since: number, rate: number, fade: number) => Math.exp(-since * fade) * Math.sin(since * rate);
  return { pedal: pulse((beat % 2) / 2, 0.06, 0.15), hatPedal: 0.35, cymbal: { crash: ring((t % 4), 9, 1.1), ride: ring((t + 0.25) % 0.5, 14, 6) * 0.5, hihat: ring(t % 0.25, 30, 14) } } as unknown as Pose;
}
const C = new Vector3();
let clock = Number(params.get("t") ?? 0) || 0, last = performance.now(), frames = 0, fpsAt = last, fps = 0, spun = 0;
renderer.setAnimationLoop(() => {
  const nowMs = performance.now(), dt = Math.min(0.1, (nowMs - last) / 1000);
  last = nowMs;
  if (!state.freeze) clock += dt;
  if (state.spin) spun += dt * 0.35;
  stage.rotation.y = spun;
  const thing = THINGS[state.object];
  write(state.light === "show" ? showLamps(clock, thing.centre) : PLAIN);
  const p = state.move ? played(nowMs / 1000) : null;
  let detail = false;
  if (now) {
    now.built.pose?.(p); now.old.pose?.(p);
    for (const f of now.built.fines) { f.fine.visible = state.fine === "on" || (state.fine === "auto" && fineFrom(viewStart, f.at)); detail ||= f.fine.visible; }
  }
  controls.update();
  post.render();
  frames++;
  if (nowMs - fpsAt > 1000) { fps = frames; frames = 0; fpsAt = nowMs; }
  const b = now?.built;
  const shown = state.piece === "old" ? thing.today : `rebuilt: ${Math.round(((b?.triangles ?? 0) - (detail ? 0 : b?.fineTriangles ?? 0)) / 1000)}k triangles${detail ? "" : state.fine === "off" ? " (small detail off)" : " (small detail hidden: this view starts far off, and holds that while you move in it)"}`;
  info.innerHTML = `<b>${thing.name}</b> &nbsp; ${shown} &nbsp; | ${camera.position.distanceTo(C.set(...thing.centre)).toFixed(1)} m away &nbsp; | ${fps} fps &nbsp; | O swaps the two builds, drag to look around`;
});
(window as unknown as { __props: unknown }).__props = {
  state, built: () => now?.built, lights, room, camera,
  set: (o: Partial<State>) => { const re = (o.object !== undefined && o.object !== state.object) || (o.shine !== undefined && o.shine !== state.shine) || (o.tex !== undefined && o.tex !== state.tex); const obj = o.object !== undefined && o.object !== state.object; Object.assign(state, o); sync(); if (re) rebuild(); else show(); if (o.view || obj) setView(state.view); if (o.aa !== undefined) buildPost(); },
  clock: (t?: number) => { if (t !== undefined) clock = t; return clock; },
  look: (pos: V3, at: V3) => { camera.position.set(...pos); controls.target.set(...at); controls.update(); },
  /** the picture as drawn, written to rig/spike/<name>.png by the dev server (a capture to judge by) */
  shot: async (name: string) => { post.render(); const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png")); if (blob) await fetch(`/spike/shot?name=${encodeURIComponent(name)}`, { method: "POST", body: blob }); return blob?.size ?? 0; },
};
