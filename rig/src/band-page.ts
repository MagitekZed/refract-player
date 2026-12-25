// The band spike (rig/band.html): the whole band on its stage set for one song, playing along with its mix, to judge
// and edit the players up close before they go into the show (the owner, 2026-11-16: "should we do them all in a spike
// so we can more easily view and edit them?"). The set and the players' marks are the show's own (src/stage.ts, from
// the planner's band for the song: /api/generate); each player moves on their own part's notes (src/performer.ts); the
// drummer is the drummer spike's physics body at the kit (all of it src/band-rig.ts, the show's own band).
//
// Since 2026-11-20 it is drawn as the show draws it (the owner: "lets make sure that the band view spike uses the new
// instruments before we move on to building the new looks"): the stage's rebuilt objects (src/kit-detail.ts,
// src/set-detail.ts, src/set-pieces.ts: the kit, the guitars in the players' hands, the amps, the decks, the stands),
// in the show's own light model (src/shine.ts) under plain white lamps, through the show's tone map and bloom with
// its edges smoothed; a piece's small detail by the view as picked (src/prop-geo.ts fineFrom). `&detail=0`: the
// objects as they were; `&aa=0`: without the smoothing; `&people=0`: the players as they were (the rebuilt ones:
// src/figure-detail.ts); `&small=0`: the rebuilt players without their small detail. And with the show's real shadows (src/shadows.ts; the owner's list, 2026-11-20): the page's
// four lamps cast the band's and the set's, on the deck, the floor and each other; `&shadows=0`: none. And in the
// song's own finish, as its show (src/finishes.ts): `&finish=<name>` any finish, `&finish=cherry` as built.
//   /band.html?track=<slug>&t=<seconds>&mute=1&view=<name>&detail=0&aa=0&people=0&shadows=0&finish=<name>
import { PerspectiveCamera, Scene, Color, Mesh, HemisphereLight, PlaneGeometry, BoxGeometry } from "three";
import { WebGPURenderer, type MeshStandardNodeMaterial } from "three/webgpu";
import { uniform, vec3 } from "three/tsl";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { type V3 } from "./drummer";
import { stageSet, buildStage, STAGE_SURFACES, SET, type Band, type Role } from "./stage";
import { BandRig, MOVING } from "./band-rig";
import { LightBuffer } from "./lights";
import { newRoom } from "./shine";
import { buildKitDetail } from "./kit-detail";
import { buildSetDetail, guitarDetail, DETAIL_KINDS } from "./set-detail";
import { standDetail, micDetail } from "./set-pieces";
import { propTextures, rugShadows } from "./prop-textures";
import { propMaterials, stageMaterialsToday } from "./prop-materials";
import { fineFrom, PERSON_FINE } from "./prop-geo";
import { writeLamps, STAGE_LAMPS, litMatte, litBandMaterials, pagePicture, pageLamps, castPage } from "./page-stage";
import { ShadowMaps, stillCaster, SHADOW } from "./shadows";
import { buildFigureDetail, personLook, HAIR_STYLES, type HairStyle } from "./figure-detail";
import { familyOf, rockOf, finishOf, ROCK } from "./finishes";
import { personMaterials, coloursOf } from "./person-materials";
import { outfitAsked, PLAIN_OUTFIT } from "./wardrobe";
import { carryKit } from "../../planner/src/kit-carry.ts";
import { cleanTitle } from "./wall-text";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
const track = (params.get("track") || "sk8er-boi").replace(/[^a-z0-9-]/gi, "");
const info = $("info");

// ---- the room: the show's light buffer under plain lamps, the show's faint fill

const canvas = $<HTMLCanvasElement>("view");
const renderer = new WebGPURenderer({ canvas, antialias: false });
await renderer.init();
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
const scene = new Scene();
scene.background = new Color(0x000000);
scene.add(new HemisphereLight(0x303848, 0x000000, 0.5));
const camera = new PerspectiveCamera(40, 1, 0.05, 200);
const controls = new OrbitControls(camera, canvas);
controls.enabled = false;
const lights = new LightBuffer(), room = newRoom();
writeLamps(lights, room, STAGE_LAMPS);
// the show's real shadows, cast by the page's own lamps; `&shadows=0`: none, every surface's shader as it was
const shadows = params.get("shadows") !== "0" ? new ShadowMaps() : null, lamps = pageLamps(lights);
// (their edges widen with the distance from what casts them, as the show's; `&penumbra=0`: every edge one width)
if (shadows) shadows.widen = params.get("penumbra") !== "0";
const floor = new Mesh(new PlaneGeometry(60, 40).rotateX(-Math.PI / 2), litMatte(lights, 0x4a4a52, 0.95, 0, 1, shadows));
floor.position.set(0, 0, -2); scene.add(floor);
// the LED wall's place (dark) and the apron's lip, for scale
const wall = new Mesh(new PlaneGeometry(28, 9), litMatte(lights, 0x2a2a30, 1, 0, 1, shadows)); wall.position.set(0, 5.1, -12); scene.add(wall);
const lip = new Mesh(new BoxGeometry(30, 0.25, 0.3), litMatte(lights, 0x3a3a3e, 0.9, 0, 1, shadows)); lip.position.set(0, 0.12, 2.15); scene.add(lip);

// ---- the song and its band

info.textContent = `reading ${track}: the planner writes the show's band...`;
const map = carryKit(await (await fetch(`/maps/${track}.json`)).json());
let band: Band, seed = 1;
try {
  const sheet = await (await fetch(`/api/generate?track=${encodeURIComponent(track)}`)).json();
  band = sheet.band;
  seed = Number(sheet.generated?.seed) || 1;
  if (!band) throw new Error("no band in the sheet");
} catch (e) {
  band = { layout: "mid", electronic: false, riser: false, members: [{ role: "vocals", lane: "vocals" }, { role: "guitar", lane: "guitar" }, { role: "bass", lane: "bass" }, { role: "drums", lane: "kick" }] };
  console.warn("the planner's band could not be read; a four-piece stands in", e);
}
const set = stageSet(band);

// ---- the set and the band, as the show draws them (src/main.ts): the stage's objects rebuilt unless `&detail=0`,
// each piece's small detail and its middle kept for the view's rule

const detail = params.get("detail") !== "0";
// the players rebuilt (src/figure-detail.ts), the drummer too; `&people=0`: as they were
const people = params.get("people") !== "0", peopleMade = new Map();
// (a look to judge: `&hair=<a cut>` (figure-detail.ts HAIR_STYLES) and `&fem=1|0` give every rebuilt player that
// hair and that build; without, each player's own cut by the kind of the song's music)
const hairAsk = (HAIR_STYLES as readonly string[]).includes(params.get("hair") ?? "") ? (params.get("hair") as HairStyle) : null, femAsk = params.get("fem");
const wearAsk = params.get("wear"), wardrobe = params.get("wardrobe") !== "0";
const setMats = stageMaterialsToday(lights, STAGE_SURFACES, shadows);
// the song's finish, as its show's (by its tags and the show's seed); `&finish=<name>`: that one
const finish = finishOf(params.get("finish"), map as never, seed);
const tex = detail ? propTextures(finish) : null;
const M = tex ? propMaterials(lights, room, tex, { shine: true, textures: true }, shadows, finish) : null;
const fines: { fine: { visible: boolean }; at: V3; reach?: number }[] = [];
// (the kit, the guitars and the singer's stand are drawn as things that move: the band's own)
// (what casts a shadow, as in the show: the set drawn still, the rebuilt backline, each player with what they hold, the kit)
const still = buildStage(set, setMats, { skip: [...MOVING, ...(detail ? DETAIL_KINDS : [])] });
scene.add(still); shadows?.cast(stillCaster(still));
if (M) { const sd = buildSetDetail(set, M, { kinds: DETAIL_KINDS.filter((k) => !MOVING.includes(k)), across: SET.wall.across }); scene.add(sd.group); fines.push(...sd.pieces); shadows?.cast(stillCaster(sd.group)); for (const p of sd.pieces) shadows?.targets.push({ at: p.at, r: SHADOW.ball.set, w: SHADOW.piece }); }
const drums = set.marks.drums;
// the band, the show's own (src/band-rig.ts); `&build=0`: one build for all
const bandRig = new BandRig(band, set, map, seed, litBandMaterials(lights, setMats, 0.85, shadows), {
  slim: params.get("build") !== "0", kind: { family: familyOf(map as never), rock: rockOf(map as never) >= ROCK },
  // (what they wear: each one's own outfit; `&wardrobe=0` the T-shirt, jeans and boots; `&wear=hoodie,jacket,beanie`
  // every player in what is named, the rest plain: src/wardrobe.ts outfitAsked)
  figure: (role, ch) => { if (!people) return null; const c = { ...ch, fem: femAsk ? femAsk === "1" : ch.fem, cut: hairAsk ?? ch.cut, outfit: wearAsk !== null ? outfitAsked(wearAsk) : wardrobe ? ch.outfit : PLAIN_OUTFIT }; return buildFigureDetail(personMaterials(lights, room, coloursOf(c.tone, c.hairTone, finish.shirts[role], c.fem, finish.jeans, c.outfit), peopleMade, shadows), personLook(role, c)); },
  ...(M ? {
    kit: drums ? () => { const k = buildKitDetail(M, { flash: true }); rugShadows(tex!.rug, k.shadows); fines.push({ fine: k.fine, at: [drums.at[0], drums.at[1] + 0.8, drums.at[2] + 0.4] }); return k; } : undefined,
    guitar: (bass: boolean, at: V3) => { const g = guitarDetail(M, bass); fines.push({ fine: g.userData.fine, at: [at[0], at[1] + 1.05, at[2]] }); return g; },
    stand: (g) => standDetail(M, g, set), mic: () => micDetail(M),
  } : {}),
});
scene.add(bandRig.group);
// each player's small detail (src/figure-detail.ts SMALL), by the view as picked, from a player's own reach;
// `&small=0`: never
const small = params.get("small") !== "0";
const smallOf = (fine: { visible: boolean } | undefined, at: readonly number[] | undefined, up: number) => { if (!fine) return; if (small && at) fines.push({ fine, at: [at[0], at[1] + up, at[2]], reach: PERSON_FINE }); else fine.visible = false; };
for (const s of bandRig.seats) smallOf(s.figure.fine, set.marks[s.role]?.at, 1.1);
smallOf(bandRig.drummer?.figure.fine, drums?.at, 0.9);
// each player a ball about their chest as they move (the band's `where`), the kit and its drummer one about the kit
const where = new Map<Role, V3>();
if (shadows) {
  for (const s of bandRig.seats) shadows.cast({ root: s.group, at: () => where.get(s.role), r: SHADOW.ball.player }, { r: SHADOW.ball.chest });
  if (bandRig.drummer && drums) shadows.cast({ root: bandRig.drummer.group, at: [drums.at[0], drums.at[1] + 0.8, drums.at[2] + 0.4], r: SHADOW.ball.kit }, { r: SHADOW.ball.chest * 2 });
}
/** the band posed at t, and the lamps' maps of it, for the frame about to be drawn */
const pose = (t: number): void => { bandRig.update(t); if (shadows) { bandRig.where(where); castPage(shadows, lamps, renderer as never, scene as never, camera.position.toArray(), controls.target.toArray(), camera.fov); } };
const feel = bandRig.feel;
// "flash the drums": each head's own material glows with its hit (a light of its own, over the lamps')
const FLASH = vec3(1, 0.35, 0.1), flashOf = new Map<string, { value: number }>();
for (const [piece, head] of Object.entries(bandRig.drummer?.kit.heads ?? {})) {
  const m = head!.material as MeshStandardNodeMaterial, u = uniform(0);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  m.emissiveNode = (m.emissiveNode as any).add(FLASH.mul(u)); m.needsUpdate = true;
  flashOf.set(piece, u);
}

// ---- the views: the whole band, the show's distance, each player up close, free

type View = { pos: V3; look: V3; fov: number };
const VIEWS: Record<string, View> = {
  band: { pos: [-7.5, 4.2, 8.5], look: [0, 1.3, -4.6], fov: 40 },
  front: { pos: [0, 2.6, 9.5], look: [0, 1.4, -4.6], fov: 40 },
  above: { pos: [0, 11, 3.5], look: [0, 0.4, -4.6], fov: 50 },
  show: { pos: [0, 4.8, 24], look: [0, 5.2, -5], fov: 48 },
};
/** A player up close, from the house's side of them (`d` from their mark, in the stage's frame), looking at `look`. */
const closeOf = (mark: { at: V3; yaw: number }, d: V3, look: V3): View => ({ pos: [mark.at[0] + d[0], mark.at[1] + d[1], mark.at[2] + d[2]], look: [mark.at[0] + look[0], mark.at[1] + look[1], mark.at[2] + look[2]], fov: 36 });
const CLOSE: Partial<Record<Role, [V3, V3]>> = { drums: [[1.7, 1.4, 2.4], [0, 1.0, 0.2]], piano: [[-0.6, 1.2, 2.7], [0.5, 0.9, 0]], dj: [[1.0, 1.0, 2.6], [0, 1.2, 0.3]] };
const NAMES: Record<Role, string> = { vocals: "the singer", guitar: "the guitarist", bass: "the bassist", keys: "the keys", piano: "the pianist", synth: "the synth", drums: "the drummer", dj: "the DJ" };
for (const m of band.members) { const mark = set.marks[m.role]; if (mark) { const [d, look] = CLOSE[m.role] ?? [[1.1, 1.0, 2.3], [0, 1.1, 0.15]]; VIEWS[`close-${m.role}`] = closeOf(mark, d, look); } }
const cam = $<HTMLSelectElement>("cam");
for (const [k, label] of [["band", "the whole band"], ["front", "front"], ["above", "above"], ["show", "the show's distance"], ...band.members.filter((m) => VIEWS[`close-${m.role}`]).map((m) => [`close-${m.role}`, `close: ${NAMES[m.role]}`]), ["free", "free (drag)"]]) cam.add(new Option(label, k));
// a piece's small detail goes by the view as picked (a view is a shot; free, from where the camera was let go)
let viewStart: V3 = [0, 0, 0];
function setView(name: string): void {
  controls.enabled = name === "free";
  if (name !== "free") {
    const v = VIEWS[name] ?? VIEWS.band;
    camera.position.set(...v.pos); camera.fov = v.fov; camera.lookAt(...v.look); camera.updateProjectionMatrix();
    controls.target.set(...v.look);
  }
  viewStart = camera.position.toArray() as V3;
}
cam.value = params.get("view") && VIEWS[params.get("view")!] ? params.get("view")! : "band";
setView(cam.value);
cam.onchange = () => setView(cam.value);
const picture = pagePicture(renderer, scene, camera);
picture.build(params.get("aa") !== "0");
function resize(): void { const w = canvas.clientWidth, h = canvas.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix(); }
addEventListener("resize", resize);
resize();

// ---- the clock (as the drummer page's)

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
  if (!on) free = Math.min(duration, now());
  // played again at the end: from the start
  if (on && free >= duration - 0.05) free = 0;
  playing = on;
  $("play").textContent = on ? "pause" : "play";
  if (on) { freeSince = performance.now(); audio.currentTime = free; audio.play().catch(() => { /* no audio: the clock runs on its own */ }); }
  else audio.pause();
}
$("play").onclick = (e) => { play(!playing); (e.currentTarget as HTMLElement).blur(); };
($<HTMLSelectElement>("speed")).onchange = (e) => { free = now(); freeSince = performance.now(); audio.playbackRate = Number((e.target as HTMLSelectElement).value); };
($<HTMLInputElement>("mute")).onchange = (e) => { audio.muted = (e.target as HTMLInputElement).checked; };
const seek = $<HTMLInputElement>("seek");
const seekTo = (s: number) => { free = s; freeSince = performance.now(); audio.currentTime = s; };
seek.oninput = () => seekTo(Number(seek.value) * duration);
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

// ---- each frame

const bars = (map.grid?.bars ?? []) as { i: number; start: number; end: number }[];
const lineup = `${band.electronic ? "a DJ booth" : band.members.map((m) => `${m.role}${m.sings ? " (sings)" : ""}`).join(", ")} &nbsp; (${band.layout}${band.riser ? ", the drums on a riser" : ""})`;
let frames = 0, fpsAt = performance.now(), fps = 0;
renderer.setAnimationLoop(() => {
  // the song's end stops the playing (the clock ran on past the lanes: the owner, 2026-11-16)
  if (playing && now() >= duration) { play(false); free = duration; }
  const t = now();
  if (!playing) free = t;
  pose(t);
  const p = bandRig.drum;
  const flashOn = ($<HTMLInputElement>("flash")).checked;
  for (const [piece, u] of flashOf) u.value = flashOn && p ? p.struck[piece as "snare"] * 2 : 0;
  for (const f of fines) f.fine.visible = fineFrom(viewStart, f.at, f.reach);
  if (controls.enabled) controls.update();
  picture.render();
  if (document.activeElement !== seek) seek.value = String(Math.min(1, t / duration));
  frames++;
  if (performance.now() - fpsAt > 1000) { fps = frames; frames = 0; fpsAt = performance.now(); }
  const bar = bars.find((b) => b.start <= t && t < b.end);
  const busy = bandRig.seats.map((s) => `${s.role} ${bandRig.poseOf(s.role, t)!.playing.toFixed(1)}`).join(", ");
  info.innerHTML = `<b>${(map.track?.title ?? track).replace(/</g, "&lt;")}</b> &nbsp; ${t.toFixed(2)} s${bar ? `, bar ${bar.i}` : ""} &nbsp; | ${lineup} &nbsp; | playing: ${busy} &nbsp; | intensity ${feel.at(t).toFixed(2)} &nbsp; | ${fps} fps`;
});
(window as unknown as { __band: unknown }).__band = {
  band, set, seats: bandRig.seats, now, play, setView, seekTo, look: (pos: V3, at: V3) => { camera.position.set(...pos); camera.lookAt(...at); controls.target.set(...at); }, poseOf: (role: Role, t: number) => bandRig.poseOf(role, t), fines,
  /** the picture as drawn, written to rig/spike/<name>.png by the dev server (a capture to judge by); the band posed
   *  at the page's time first (a tab that is not in front draws no frames of its own: its players stood unposed) */
  shot: async (name: string) => { pose(now()); picture.render(); const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png")); if (blob) await fetch(`/spike/shot?name=${encodeURIComponent(name)}`, { method: "POST", body: blob }); return blob?.size ?? 0; },
};
