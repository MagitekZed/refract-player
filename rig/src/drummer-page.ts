// The drummer spike (rig/drummer.html): one drummer at a kit, playing a song's kit lanes in time with its mix, from the
// motion of src/drummer.ts. Its own little stage, to judge the playing alone: the owner, 2026-11-16, "i'm thinking we do
// the drummer spike first? ... pick a song with a prominent drum kit part to play along with".
//
// Since 2026-11-20 it is drawn as the show draws its drummer (the owner's list: "fixing spikes and stuff, like the
// drummer page"): the rebuilt kit (src/kit-detail.ts) and the rebuilt player (src/figure-detail.ts) in the show's own
// light and picture (src/page-stage.ts, as the band page), under four plain lamps. It drew the first kit and the
// capsule figure under three.js lamps until then. `&detail=0`: the kit as it was; `&people=0`: the drummer as they
// were; `&aa=0`: without the edge smoothing; `&seed=`: another drummer (their build, hair and tones). And with the
// show's real shadows (src/shadows.ts), cast by the page's four lamps: the drummer's and the kit's on the riser, the
// wall and each other; `&shadows=0`: none.
//   /drummer.html?track=<slug>&t=<seconds>&mute=1&detail=0&people=0&aa=0&seed=<n>&shadows=0
import { PerspectiveCamera, Scene, Color, Mesh, BoxGeometry, HemisphereLight, PlaneGeometry } from "three";
import { WebGPURenderer, type MeshStandardNodeMaterial } from "three/webgpu";
import { uniform, vec3 } from "three/tsl";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { planOf, poseAt, feelOf, Weight, BODY, type V3, type Pose, type Lanes } from "./drummer";
import { Body } from "./drummer-physics";
import { buildKit, poseKit } from "./kit-model";
import { buildFigure, type FigurePose } from "./figure-model";
import { buildKitDetail } from "./kit-detail";
import { propTextures, rugShadows } from "./prop-textures";
import { propMaterials, stageMaterialsToday } from "./prop-materials";
import { buildFigureDetail, personLook } from "./figure-detail";
import { personMaterials, coloursOf } from "./person-materials";
import { characterOf } from "./performer";
import { outfitAsked, PLAIN_OUTFIT } from "./wardrobe";
import { CLOTHES } from "./band-rig";
import { STAGE_SURFACES } from "./stage";
import { LightBuffer } from "./lights";
import { newRoom } from "./shine";
import { fineFrom, PERSON_FINE } from "./prop-geo";
import { writeLamps, litMatte, litBandMaterials, pagePicture, pageLamps, castPage, type Lamp } from "./page-stage";
import { ShadowMaps, SHADOW } from "./shadows";
import { carryKit } from "../../planner/src/kit-carry.ts";
import { cleanTitle } from "./wall-text";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
const track = (params.get("track") || "billy-idol-rebel-yell").replace(/[^a-z0-9-]/gi, "");

// ---- the stage: the show's light buffer under four plain lamps, the show's faint fill

const canvas = $<HTMLCanvasElement>("view");
const renderer = new WebGPURenderer({ canvas, antialias: false });
await renderer.init();
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
const scene = new Scene();
scene.background = new Color(0x000000);
scene.add(new HemisphereLight(0x303848, 0x000000, 0.5));
const camera = new PerspectiveCamera(40, 1, 0.05, 100);
const controls = new OrbitControls(camera, canvas);
controls.enabled = false;

/** The drummer's lamps: a warm key from the house's right, a cool rim from upstage, a fill from the left, a wash from
 *  above (the band page's four, drawn in round one kit and a little lower: the camera is a few metres off, not a
 *  house's length). */
export const DRUM_LAMPS: Lamp[] = [
  { pos: [2.8, 4.6, 4.8], aim: [0, 0.9, 0.2], half: 24, edge: 0.4, colour: [1, 0.93, 0.84], e: 3.0 },
  { pos: [-2.4, 4.2, -2.6], aim: [0, 1.1, 0.2], half: 28, edge: 0.4, colour: [0.72, 0.84, 1], e: 1.9 },
  { pos: [-4.2, 2.4, 3.6], aim: [0, 0.9, 0.2], half: 30, edge: 0.4, colour: [1, 1, 1], e: 1.0 },
  { pos: [0, 5.6, 0.6], aim: [0, 0.4, 0.3], half: 32, edge: 0.4, colour: [1, 1, 1], e: 0.9 },
];
const lights = new LightBuffer(), room = newRoom();
writeLamps(lights, room, DRUM_LAMPS);
// the show's real shadows, cast by the page's own lamps; `&shadows=0`: none, every surface's shader as it was
const shadows = params.get("shadows") !== "0" ? new ShadowMaps() : null, lamps = pageLamps(lights);
// (their edges widen with the distance from what casts them, as the show's; `&penumbra=0`: every edge one width)
if (shadows) shadows.widen = params.get("penumbra") !== "0";
// the riser: a small platform, and a dark back wall
const riser = new Mesh(new BoxGeometry(3.4, 0.3, 2.6), litMatte(lights, 0x4a4a52, 0.95, 0, 1, shadows)); riser.position.set(0, -0.15, 0.2); scene.add(riser);
const wall = new Mesh(new PlaneGeometry(14, 6), litMatte(lights, 0x2a2a30, 1, 0, 1, shadows)); wall.position.set(0, 2.5, -1.6); scene.add(wall);

// ---- the kit: the show's rebuilt one (src/kit-detail.ts) unless `&detail=0`, its rug's shadows painted under it

const detail = params.get("detail") !== "0", people = params.get("people") !== "0";
const setMats = stageMaterialsToday(lights, STAGE_SURFACES, shadows);
const tex = detail ? propTextures() : null;
const M = tex ? propMaterials(lights, room, tex, { shine: true, textures: true }, shadows) : null;
const rebuilt = M ? buildKitDetail(M, { flash: true }) : null;
if (rebuilt) rugShadows(tex!.rug, rebuilt.shadows);
const kit = rebuilt ?? buildKit(setMats, { flash: true });
scene.add(kit.group);
// "flash the hits": each head's own material glows with its hit (a light of its own, over the lamps'), as the band page
const FLASH = vec3(1, 0.35, 0.1), flashOf = new Map<string, { value: number }>();
for (const [piece, head] of Object.entries(kit.heads)) {
  const m = head!.material as MeshStandardNodeMaterial, u = uniform(0);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  m.emissiveNode = (m.emissiveNode as any).add(FLASH.mul(u)); m.needsUpdate = true;
  flashOf.set(piece, u);
}

// ---- the drummer: the show's rebuilt player (src/figure-detail.ts) unless `&people=0`; their character by `&seed=`

// (what they wear: their own outfit; `&wardrobe=0` the T-shirt, jeans and boots; `&wear=` what is named)
const seed = Number(params.get("seed")) || 1, drawn = characterOf(seed, "drums");
const ch = { ...drawn, outfit: params.get("wear") !== null ? outfitAsked(params.get("wear")!) : params.get("wardrobe") !== "0" ? drawn.outfit : PLAIN_OUTFIT };
const figure = people
  ? buildFigureDetail(personMaterials(lights, room, coloursOf(ch.tone, ch.hairTone, CLOTHES.drums[0], ch.fem, null, ch.outfit), new Map(), shadows), personLook("drums", ch))
  : buildFigure(litBandMaterials(lights, setMats, 0.85, shadows).figure("drums"), { stick: BODY.stick, look: { hair: ch.hair } });
scene.add(figure.group);
// what casts: the kit and its drummer, each a ball about the kit's middle (as the show's drummer, src/main.ts)
if (shadows) {
  const mid: V3 = [0, 0.8, 0.4];
  shadows.cast({ root: kit.group, at: mid, r: SHADOW.ball.kit }, { r: SHADOW.ball.chest * 2 });
  shadows.cast({ root: figure.group, at: mid, r: SHADOW.ball.kit });
}
/** the lamps' maps of the kit and the drummer as posed, for the frame about to be drawn */
const cast = (): void => { if (shadows) castPage(shadows, lamps, renderer as never, scene as never, camera.position.toArray(), controls.target.toArray(), camera.fov); };

function draw(p: Pose, flashOn: boolean, t: number): void {
  figure.draw(p as unknown as FigurePose, t);
  // the pedals, the beater, the cymbals' sway (src/kit-model.ts)
  poseKit(kit, p);
  // the hits, flashed
  for (const [piece, u] of flashOf) u.value = flashOn ? (p.struck[piece as "snare"] ?? 0) * 2 : 0;
}

// ---- the views

const VIEWS: Record<string, { pos: V3; look: V3; fov: number }> = {
  three: { pos: [2.3, 1.9, 2.6], look: [0, 0.9, 0.2], fov: 38 },
  front: { pos: [0, 1.35, 3.4], look: [0, 0.95, 0], fov: 38 },
  side: { pos: [3.1, 1.2, 0.25], look: [0, 0.95, 0.2], fov: 36 },
  above: { pos: [0.4, 3.3, 1.3], look: [0, 0.75, 0.15], fov: 42 },
  stage: { pos: [0, 3.2, 12], look: [0, 1, 0], fov: 22 },
};
// the kit's small detail goes by the view as picked (a view is a shot; free, from where the camera was let go)
let viewStart: V3 = [0, 0, 0];
function setView(name: string): void {
  controls.enabled = name === "free";
  if (name !== "free") {
    const v = VIEWS[name] ?? VIEWS.three;
    camera.position.set(...v.pos); camera.fov = v.fov; camera.lookAt(...v.look); camera.updateProjectionMatrix();
    controls.target.set(...v.look);
  }
  viewStart = camera.position.toArray() as V3;
}
function resize(): void {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();
setView("three");
// the show's picture: its tone map, its soft bloom, its edge smoothing (`&aa=0` without)
const picture = pagePicture(renderer, scene, camera);
picture.build(params.get("aa") !== "0");

// ---- the song

// the map with the kit carried through the gaps the analysis left (planner/src/kit-carry.ts), as the light show reads it
const map = carryKit(await (await fetch(`/maps/${track}.json`)).json());
const ev = (k: string) => (Array.isArray(map.parts?.[k]?.events) ? (map.parts[k].events as [number, number][]) : []);
const lanes: Lanes = { kick: ev("kick"), snare: ev("snare"), hihat: ev("hihat"), toms: ev("toms"), cymbals: ev("cymbals") };
// the gaps the analysis left that the kit is carried through (planner/src/kit-carry.ts, as the light show reads them)
const carried: [number, number][] = (map.grid?.kit_carried ?? []).map((c: { start: number; end: number }) => [c.start, c.end]);
// the plan with the song's feel (its intensity bar by bar, its head-banging bursts), and the body that plays it
const plan = planOf(lanes, feelOf(map, lanes));
const body = new Body(plan);
const bars = (map.grid?.bars ?? []) as { i: number; start: number; end: number }[];
const audio = new Audio(`/audio/${track}.wav`);
audio.preload = "auto";
audio.muted = params.get("mute") === "1";
($<HTMLInputElement>("mute")).checked = audio.muted;
const duration = (map.track?.duration_s as number) || 240;
let free = Number(params.get("t") ?? 0) || 0, freeSince = performance.now(), playing = false;
audio.currentTime = free;

const offset = () => (Number(($<HTMLInputElement>("offset")).value) || 0) / 1000;
const now = (): number => {
  if (playing && !audio.paused && audio.readyState >= 2) return audio.currentTime + offset();
  if (playing) return free + ((performance.now() - freeSince) / 1000) * audio.playbackRate;
  return free;
};
function play(on: boolean): void {
  // (the time is read before the state changes: read after, a pause went back to where the playing had started)
  if (!on) free = Math.min(duration, now());
  // played again at the end: from the start
  if (on && free >= duration - 0.05) free = 0;
  playing = on;
  $("play").textContent = on ? "pause" : "play";
  if (on) { freeSince = performance.now(); audio.currentTime = free; audio.play().catch(() => { /* no audio: the clock runs on its own */ }); }
  else audio.pause();
}
// (the button gives its focus back, so the space bar is the page's and toggles once)
$("play").onclick = (e) => { play(!playing); (e.currentTarget as HTMLElement).blur(); };
($<HTMLSelectElement>("speed")).onchange = (e) => { free = now(); freeSince = performance.now(); audio.playbackRate = Number((e.target as HTMLSelectElement).value); };
($<HTMLSelectElement>("cam")).onchange = (e) => setView((e.target as HTMLSelectElement).value);
($<HTMLInputElement>("mute")).onchange = (e) => { audio.muted = (e.target as HTMLInputElement).checked; };
const seek = $<HTMLInputElement>("seek");
seek.oninput = () => { free = Number(seek.value) * duration; freeSince = performance.now(); audio.currentTime = free; };
// the song: any of the player's library (the owner: "instead of needing a url parameter to select a song, can you just make
// a picker with the existing library"), by artist and title; choosing one loads it from its start
const pick = $<HTMLSelectElement>("track");
fetch("/api/player/state").then((r) => r.json()).then((s: { tracks?: { slug: string; title?: string; artist?: string; status?: string }[] }) => {
  const ready = (s.tracks ?? []).filter((x) => x.status === "ready").map((x) => ({ slug: x.slug, label: `${x.artist ?? ""}${x.artist ? " – " : ""}${cleanTitle(x.title ?? x.slug)}` }));
  ready.sort((a, b) => a.label.localeCompare(b.label));
  if (!ready.some((x) => x.slug === track)) ready.unshift({ slug: track, label: track });
  for (const x of ready) pick.add(new Option(x.label, x.slug));
  pick.value = track;
}).catch(() => { pick.add(new Option(track, track)); });
pick.onchange = () => { const p = new URLSearchParams(location.search); p.set("track", pick.value); p.delete("t"); location.search = p.toString(); };
addEventListener("keydown", (e) => {
  const tag = document.activeElement?.tagName;
  if (e.code === "Space" && tag !== "INPUT" && tag !== "SELECT" && tag !== "BUTTON") { e.preventDefault(); play(!playing); }
});

const info = $("info");
const counts = `snare ${lanes.snare!.length}, hi-hat ${lanes.hihat!.length}, toms ${lanes.toms!.length}, cymbals ${lanes.cymbals!.length}, kick ${lanes.kick!.length}; ${plan.left} left out`;
let frames = 0, fpsAt = performance.now(), fps = 0;
// the motion: the physics body (src/drummer-physics.ts), or the plan with its springs as before, for a comparison; both
// carried frame to frame on the song's clock (a seek starts them afresh)
const weight = new Weight();
const motion = $<HTMLSelectElement>("motion");
let lastT = now();
renderer.setAnimationLoop(() => {
  // the song's end stops the playing (the clock ran on past the lanes: the owner, 2026-11-16)
  if (playing && now() >= duration) { play(false); free = duration; }
  const t = now();
  if (!playing) free = t;
  const pose = motion.value === "physics" ? body.at(t) : weight.apply(poseAt(plan, t), t - lastT);
  lastT = t;
  draw(pose, ($<HTMLInputElement>("flash")).checked, t);
  if (rebuilt) rebuilt.fine.visible = fineFrom(viewStart, [0, 0.8, 0.4]); if (figure.fine) figure.fine.visible = params.get("small") !== "0" && fineFrom(viewStart, [0, 0.9, 0], PERSON_FINE);
  if (controls.enabled) controls.update();
  cast();
  picture.render();
  if (document.activeElement !== seek) seek.value = String(Math.min(1, t / duration));
  frames++;
  if (performance.now() - fpsAt > 1000) { fps = frames; frames = 0; fpsAt = performance.now(); }
  const bar = bars.find((b) => b.start <= t && t < b.end);
  info.innerHTML = `<b>${(map.track?.title ?? track).replace(/</g, "&lt;")}</b> &nbsp; ${t.toFixed(2)} s${bar ? `, bar ${bar.i}` : ""} &nbsp; | intensity ${pose.intensity.toFixed(2)}${pose.bang > 0.01 ? " &nbsp; <b>head-banging</b>" : ""}${carried.some(([a, z]) => t >= a && t < z) ? " &nbsp; <b>groove carried</b> (the analysis dropped these bars' hits)" : ""} &nbsp; | ${counts} &nbsp; | ${fps} fps`;
});
(window as unknown as { __drummer: unknown }).__drummer = {
  plan, poseAt, now, play, setView, seekTo: (s: number) => { free = s; freeSince = performance.now(); audio.currentTime = s; },
  look: (pos: V3, at: V3) => { camera.position.set(...pos); camera.lookAt(...at); controls.target.set(...at); },
  /** the picture as drawn, written to rig/spike/<name>.png by the dev server (a capture to judge by); the drummer
   *  posed at the page's time first (a tab that is not in front draws no frames of its own), as the band page's */
  shot: async (name: string) => { const t = now(); draw(motion.value === "physics" ? body.at(t) : poseAt(plan, t), ($<HTMLInputElement>("flash")).checked, t); cast(); picture.render(); const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png")); if (blob) await fetch(`/spike/shot?name=${encodeURIComponent(name)}`, { method: "POST", body: blob }); return blob?.size ?? 0; },
};
