// The rig's entry: Three.js on WebGPU, the rig scene, the froxel haze (or the cone fallback), bloom, a camera
// with creep and cut, all driven by a cue sheet on a beat grid. By default the sheet is the planner's for the
// track (`?track=one`: maps/one.cues.json on the grid of maps/one.json, the whole song, in sync with the audio
// when the work dir is present); `?sheet=<name>` plays a hand-written sheet from rig/cues/ instead, on the grid it
// was keyed to. Renders at a fixed 2560x1440 regardless of the window, so the frame-time overlay measures the
// acceptance resolution.
import { PerspectiveCamera, TimestampQuery, Vector3, Scene, RenderTarget, LinearSRGBColorSpace, Mesh, PlaneGeometry, BoxGeometry, CylinderGeometry, Group, Box3 } from "three";
import * as WEBGPU from "three/webgpu";
import { WebGPURenderer, PostProcessing, MeshBasicNodeMaterial } from "three/webgpu";
// three 0.187 renamed PostProcessing to RenderPipeline; the typings (0.182) only know the old name.
const RenderPipeline: typeof PostProcessing = (WEBGPU as unknown as { RenderPipeline?: typeof PostProcessing }).RenderPipeline ?? PostProcessing;
import { pass, renderOutput, texture as textureNode, uniform, mix, vec2, vec4, interleavedGradientNoise, screenCoordinate, uv } from "three/tsl";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyNode = any;
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { HEADS, FOG_HEADS, LASER_HEADS, SPOT_HEADS, BEAM_HEADS, WASH_HEADS, STROBE_HEADS, BLINDER_HEADS, BEAM, PAIRS, STAGE, CROWD, RIG, BAND, VENUE, cameraPlace } from "./rig";
import { loadScene } from "./scene-loader";
import { buildShow, evalPair, gridFromMap, regrid, blankState, pulsePhase, dissolveAt, outgoingDue, shotCamera, openingOf, openingFade, openingLevel, CAMERA_PRESETS, GRADE_DEFAULTS, type CueSheet, type GridData, type PairState, type Show } from "./cues";
import { decodeWaveform, trackSeed, type WallSources } from "./wall";
import { cleanTitle } from "./wall-text";
import { loadCover } from "./wall-cover";
import { LightBuffer, LaserBuffer, HitBuffer } from "./lights";
import { FroxelFog, type FroxelDims } from "./volumetrics";
import { ConeBeams, LaserFans, CrowdHits, FxOcclusion } from "./beams";
import { RigScene } from "./scene";
import { stageSet, buildStage, setSolids, SET, type GearKind } from "./stage";
import { BandRig, MOVING, castOf } from "./band-rig";
import { buildKitDetail } from "./kit-detail";
import { buildSetDetail, guitarDetail, DETAIL_KINDS } from "./set-detail";
import { buildCables } from "./cables";
import { finishOf, familyOf, rockOf, ROCK } from "./finishes";
import { standDetail, micDetail } from "./set-pieces";
import { propTextures, rugShadows } from "./prop-textures";
import { propMaterials } from "./prop-materials";
import { newRoom, roomGlow, setHold } from "./shine";
import { RoomLight, ROOM_LIGHT } from "./room-light";
import { hallBox, CLUB } from "./hall";
import { FreeFlight, poseFrom, houseWorld, type FreePose, type FreeWorld } from "./free-camera";
import { ShadowMaps, stillCaster, SHADOW } from "./shadows";
import { buildFigureDetail, personLook } from "./figure-detail";
import { personMaterials, coloursOf } from "./person-materials";
import { PLAIN_OUTFIT } from "./wardrobe";
import { CLOTHES } from "./band-rig";
import { fineFrom, PERSON_FINE } from "./prop-geo";
import { closeCameras } from "./band-cameras";
import { BandSpots, BAND_SPOT, leadsOf } from "./band-spots";
import { carryKit } from "../../planner/src/kit-carry.ts";
import { CrowdMusic, typicalBeat } from "./crowd";
import { staffCues, PLAY } from "./staff";
import { RoomFeed } from "./room-feed";
import { filmOf, driftAt, driftShare, grainFrame, FILMS, type FilmName } from "./film";
import { FilmUniforms, filmLens, filmFinish, dirtTexture } from "./film-nodes";
import { screenOf, showHues, wallSpans, feedTakes, takeAt, wallLevel, sidePlaces, screenGlows, wallWithFeed, SCREEN_GLOW, SIDE, FEED, FEED_CAMERA } from "./screens";
import { ScreenFeed, ScreenMeter, screenColour, FEED_SIZE } from "./screen-nodes";
import { Solids } from "./band-solids";
import { BoothScreen, BOOTH, wallLanesOf } from "./booth-screen";
import { BoothDecks } from "./booth-decks";
import { BoothStrip } from "./booth-strip";
import { Stats } from "./overlay";
import { TONE_MAPS, BLOOM_SETTINGS, RENDER_DEFAULTS, RENDER_OFF, parseRenderOptions, type RenderOptions } from "./render";
import { frameDue, Rest, breather, framesOrTimer } from "./pace";
import { hostOf } from "./show-view";
import { showSearch, type ShowList, generatedSearch, type GeneratedEntry } from "./shows";
import { plannerQuery } from "./planner-switches";
import { exportClock, encodeShow, type ExportSink, type ExportOptions } from "./export";
// The pilot-grid fixture: bars 120-145 of One as the pilot's medium map numbered them (12 bars above
// maps/one.json). The hand-written sheets in rig/cues/ are keyed to it (`map: "one.medium"`) and stay so; the
// planner's sheets are keyed to the schema 1.0 maps, fetched from the dev server (rig/README.md, "The grid").
import pilotGridJson from "./data/one.grid.json";
/** What the overlay's sheet line says of a show written without a move of the motion pass (the stamp's word, its plain name). */
const MOTION_PASS: readonly (readonly [string, string])[] = [["voiceline", "the voice's line as it was"], ["contour", "the stepping beam in its order"], ["stepline", "the deck stepping on every note"], ["phrases", "the stabs travelling on a count"], ["lean", "the heads' glide as it was"], ["petals", "the bloom's pairs switching"], ["breath", "the halo's ring one size a phrase"], ["heard", "every transcribed note played"], ["slide", "no slides between notes"], ["picking", "a picked guitar's stacks played whole"]];

type Mode = "froxel" | "cones" | "none";
/** The features added after the engine decision, switchable for measuring each one's cost; `cull` is the
 *  froxel pass's per-tile cone cull (`?cull=0` for the signed-off every-cone gather), `stress` the number of
 *  cone lights to light in all (`?stress=96`: the rig's heads plus jittered copies, 0 = the rig as built), `hits` the
 *  laser landings on the crowd (decision 12: the dot and the lit heads where a beam ends on the crowd; `?hits=0` off,
 *  the beams still end on the heads). */
export interface Features { laserFog: boolean; structure: boolean; cull: boolean; laserCull: boolean; stress: number; wallLight: boolean; hits: boolean; occlude: boolean }

// the render-quality options (render.ts): all five on by default since 2026-11-09, `?post=off` the signed-off look
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** The transport's show picker: the ready shows from the dev server (GET /api/shows, src/shows.ts), the one playing
 *  selected; picking another reloads the page on it, carrying the audio box and the viewer's own settings. A third
 *  heading lists the generated shows: every analysed track, built by the planner when picked. */
function initShowPicker(sheetName: string, track: string): void {
  const sel = $<HTMLSelectElement>("show");
  fetch("/api/shows").then((r) => r.json() as Promise<ShowList>).then((list) => {
    for (const s of list.skipped) console.info(`[shows] ${s.sheet} not listed: ${s.reason}`);
    const tours = list.tours ?? [];
    const generated: GeneratedEntry[] = list.generated ?? [];
    const genHere = sheetName === `gen:${track}` ? generated.find((g) => g.track === track) : undefined;
    const here = [...list.shows, ...tours].find((s) => s.sheet === sheetName && s.track === track);
    sel.replaceChildren();
    if (!here && !genHere) {
      const o = new Option(list.shows.length ? `pick a show (${list.shows.length} ready)` : "no shows ready", "");
      o.disabled = true; o.selected = true; sel.add(o);
    }
    // two headings: the shows, and the tours (sheets to judge a vocabulary by, not shows)
    const group = (label: string, entries: typeof list.shows, key: string) => {
      if (!entries.length) return;
      const g = document.createElement("optgroup");
      g.label = label;
      entries.forEach((s, i) => g.append(new Option(s.title, `${key}:${i}`, false, s === here)));
      sel.append(g);
    };
    group("shows", list.shows, "show");
    if (generated.length) {
      const g = document.createElement("optgroup");
      g.label = "Generated";
      generated.forEach((e, i) => g.append(new Option(`${e.title} (generated)`, `gen:${i}`, false, e === genHere)));
      sel.append(g);
    }
    group("library tours", tours, "tour");
    sel.title = `the shows made for show version ${list.version} whose track has a map and audio, and the tours`;
    sel.addEventListener("change", () => {
      const [key, i] = sel.value.split(":");
      if (key === "gen") { const g = generated[Number(i)]; if (g) location.search = generatedSearch(location.search, g, $<HTMLInputElement>("audio").checked); return; }
      const show = (key === "tour" ? tours : list.shows)[Number(i)];
      if (show) location.search = showSearch(location.search, show, $<HTMLInputElement>("audio").checked);
    });
  }).catch(() => { sel.replaceChildren(new Option("shows: dev server only", "")); sel.disabled = true; });
}
const fatal = (msg: string) => { const el = $("fatal"); el.style.display = "flex"; el.textContent = msg; console.error(msg); hostOf()?.failed(msg); };

// The scene (rig/scenes/<name>.json, `?scene=`) and the hand-written cue sheets (rig/cues/<name>.json, `?sheet=`);
// vite bundles every file of both folders and the name picks one at load. The maps and the planner's sheets
// (maps/<slug>.json, maps/<slug>.cues.json) are read from disk by the dev server at request time (vite.config.ts),
// so re-running the planner and reloading the page is the whole loop.
const sceneModules = import.meta.glob("../scenes/*.json");
const sheetModules = import.meta.glob("../cues/*.json");
async function loadJson(modules: Record<string, () => Promise<unknown>>, kind: "scenes" | "cues", name: string): Promise<unknown> {
  const key = `../${kind}/${name}.json`;
  const load = modules[key];
  if (!load) throw new Error(`no ${kind === "scenes" ? "scene" : "cue sheet"} "${name}" (rig/${kind}/${name}.json); available: ${Object.keys(modules).map((k) => k.slice(kind.length + 4, -5)).join(", ")}`);
  return ((await load()) as { default: unknown }).default;
}
async function fetchJson(url: string, what: string): Promise<unknown> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${what}: ${url} -> ${r.status} ${(await r.text()).trim()}`);
  return r.json();
}

/** The sheet and the grid it is keyed to. A hand-written sheet (`?sheet=`) says which grid in its `map` field:
 *  `one.medium` is the pilot fixture, `maps/<slug>.json` a schema 1.0 map. The planner's sheet for `?track=` is
 *  keyed to that track's map by construction. */
/** The parts of a schema 1.0 map the wall's programmes read (docs/SONG-MAP-SCHEMA.md). */
interface MapData { track?: { title?: string; source_sha256?: string }; envelopes?: { hop_s?: number; db?: Record<string, number[]> }; loudness?: { hop_s?: number; momentary_lufs?: number[] }; harmony?: { chords?: [number, number, string, number][] } }
async function loadSheetAndGrid(params: URLSearchParams, track: string): Promise<{ sheet: CueSheet; grid: GridData; sheetLabel: string; gridLabel: string; map: MapData | null }> {
  const sheetName = params.get("sheet");
  // `?carry=0`: the map's kit lanes as the analysis left them, no kit carried through its gaps (planner/src/kit-carry.ts),
  // the rig's lanes and (for a generated show) the planner's reading alike
  const carry = params.get("carry") !== "0";
  if (params.get("gen") && !sheetName) {
    // a generated show: the planner writes it now on the dev server (the current planner, the URL's seed or the track's
    // own hash), keyed to the track's map; `?size=0` asks for it without the planner's size rules (rules/size.ts), the
    // show as it was before them, for a comparison on the same seed
    // `?line=0` asks for it with a fast part as before 2026-11-12, every note a stab on its own beam (Song.line)
    // and `?figures=0` as the line alone wrote it, before the figures of 2026-11-12 (Song.figures)
    // `?dials=0` asks for it without the dials' cues (planner/src/rules/dials.ts): the haze by its look, one grade for the song
    // `?vocals=0` asks for it without the vocal designs (planner/src/rules/vocals.ts): a quiet song's choruses with their look's own lasers
    // `?rock=0` asks for it with the song's class read without the rock rule (planner/src/reading/energy.ts)
    // `?beams=0` asks for it without the beam designs (planner/src/rules/beams.ts): the beams where their looks have them
    // `?licks=0` asks for it without the licks' statements (planner/src/rules/licks.ts)
    // `?steps=0` asks for it without the passage steps (planner/src/rules/steps.ts)
    // `?cuts=0` asks for it without the cuts on the music (planner/src/rules/cuts.ts)
    // `?patterns=0` asks for it without the note patterns (planner/src/reading/playing.ts)
    // `?voiceline=0`, `?contour=0`, `?stepline=0`, `?phrases=0`, `?lean=0`, `?petals=0`, `?breath=0`, `?heard=0`, `?slide=0`, `?picking=0` ask for it without that
    // move of the motion pass of 2026-11-21 (planner/src/library/types.ts MOVES)
    // `?shots=0` asks for the camera as before the band's shots (planner/src/rules/shots.ts; the band's spots dark too)
    // (and every other of the planner's switches, src/planner-switches.ts: `?holds=0`, `?arrivals=0`, `?drive=0`...)
    const seed = params.get("seed");
    const map = await fetchJson(`/maps/${track}.json`, `no map for track "${track}"`);
    const sheet = (await fetchJson(`/api/generate?track=${encodeURIComponent(track)}${seed ? `&seed=${encodeURIComponent(seed)}` : ""}${plannerQuery(params)}`, `the generated show for "${track}"`)) as CueSheet & { generated?: { seed?: number; size?: boolean; dials?: boolean; vocals?: boolean; rock?: boolean; beams?: boolean; licks?: boolean; steps?: boolean; cuts?: boolean; patterns?: boolean; carry?: boolean; shots?: boolean; holds?: boolean; arrivals?: boolean; drive?: boolean; fills?: boolean } };
    return { sheet, grid: gridFromMap(map as { grid: { bars: never[] } }, sheet.map, { carry }), sheetLabel: `generated (${sheet.planner ? `${sheet.planner.name} ${sheet.planner.version}` : "planner"}, seed ${sheet.generated?.seed ?? "?"}${sheet.generated?.size === false ? ", the size rules off" : ""}${sheet.generated?.dials === false ? ", the dials off" : ""}${sheet.generated?.vocals === false ? ", the vocal designs off" : ""}${sheet.generated?.rock === false ? ", the rock rule off" : ""}${sheet.generated?.beams === false ? ", the beam designs off" : ""}${sheet.generated?.licks === false ? ", the licks' statements off" : ""}${sheet.generated?.steps === false ? ", the passage steps off" : ""}${sheet.generated?.cuts === false ? ", the cuts on the grid" : ""}${sheet.generated?.patterns === false ? ", the note patterns off" : ""}${sheet.generated?.shots === false ? ", the camera as before the band's shots" : ""}${sheet.generated?.carry === false ? ", no kit carried" : ""}${sheet.generated?.holds === false ? ", the long holds as before" : ""}${sheet.generated?.arrivals === false ? ", the climbs whole as before" : ""}${sheet.generated?.drive === false ? ", no tighter hold where the band drives" : ""}${sheet.generated?.fills === false ? ", the fills off" : ""}${MOTION_PASS.filter(([w]) => (sheet.generated as Record<string, unknown> | undefined)?.[w] === false).map(([, says]) => `, ${says}`).join("")})`, gridLabel: `maps/${track}.json`, map: map as MapData };
  }
  if (sheetName) {
    const sheet = (await loadJson(sheetModules, "cues", sheetName)) as CueSheet;
    const pilot = pilotGridJson as unknown as GridData & { track: string; source: string };
    if (sheet.map === `${pilot.track}.medium` || sheet.map === pilot.source) return { sheet, grid: pilot, sheetLabel: `cues/${sheetName}.json`, gridLabel: `the pilot grid (src/data/one.grid.json, bars ${pilot.bars[0].i}-${pilot.bars[pilot.bars.length - 1].i} of ${pilot.source})`, map: null };
    const m = /^maps\/([a-z0-9-]+)\.json$/.exec(sheet.map ?? "");
    if (!m) throw new Error(`cue sheet "${sheetName}" is keyed to "${sheet.map}": give its map as maps/<slug>.json (a schema 1.0 map) or one.medium (the pilot grid fixture)`);
    const map = await fetchJson(`/maps/${m[1]}.json`, `the map cue sheet "${sheetName}" is keyed to`);
    // a sheet may carry its own grid where the map's is wrong (Sandstorm's riff-only intro and kick-less breakdown)
    const fromMap = gridFromMap(map as { grid: { bars: never[] } }, sheet.map, { carry });
    return { sheet, grid: sheet.grid ? regrid(fromMap, sheet.grid) : fromMap, sheetLabel: `cues/${sheetName}.json`, gridLabel: sheet.grid ? `${sheet.map} (the sheet's own grid)` : sheet.map, map: map as MapData };
  }
  const map = await fetchJson(`/maps/${track}.json`, `no map for track "${track}"`);
  const sheet = (await fetchJson(`/maps/${track}.cues.json`, `no planner sheet for track "${track}" (run: node planner/src/cli.ts ${track})`)) as CueSheet;
  if (sheet.map !== `maps/${track}.json`) throw new Error(`maps/${track}.cues.json is keyed to "${sheet.map}", not maps/${track}.json; re-run the planner`);
  return { sheet, grid: gridFromMap(map as { grid: { bars: never[] } }, sheet.map, { carry }), sheetLabel: `maps/${track}.cues.json (${sheet.planner ? `${sheet.planner.name} ${sheet.planner.version} seed ${sheet.planner.seed}` : "planner"})`, gridLabel: `maps/${track}.json`, map: map as MapData };
}

async function main() {
  const params = new URLSearchParams(location.search);
  const [W, H] = (params.get("res") ?? "2560x1440").split("x").map(Number);
  const track = params.get("track") ?? "one";
  // `?export=1`: the page renders the show offline for scripts/export.mjs (src/export.ts): no audio of its own, and once
  // the script asks, the frames drawn on the export's clock instead of the wall clock (`__rig.exportShow`)
  const exportMode = params.get("export") === "1";
  // `?embed=1`: the rig as the player's show view: no audio of its own, no dev controls, the player's clock
  const host = hostOf();
  // (the dev controls come up with the player's debug mode, inside its chrome: `syncDebug`, as the frames go by)
  let debugSig = "";
  const syncDebug = (): void => {
    if (!host) return;
    const d = host.debug?.() ?? null, sig = JSON.stringify(d);
    if (sig === debugSig) return;
    debugSig = sig;
    for (const id of ["panel", "transport", "overlay"]) $(id).classList.toggle("hidden", !d);
    for (const side of ["top", "right", "bottom", "left"] as const) document.body.style.setProperty(`--in-${side}`, `${d ? d[side] : 0}px`);
  };
  if (host) { document.body.classList.add("hosted"); syncDebug(); }
  // what may have changed a paused show's picture with the clock standing still: a key, a click, a dial dragged, the
  // window resized (here; the player's page counts its own: `touched`), the album art arriving late
  let pokes = 0;
  if (host) for (const ev of ["keydown", "pointerdown", "pointerup", "input", "change", "wheel", "resize"]) window.addEventListener(ev, () => { pokes++; }, { capture: true, passive: true });
  // The load, smoothed (the owner, 2026-11-21: "the app tends to hang for a second or two while it loads. we could
  // smooth that out"; src/pace.ts has the measurements). Under the player this page shares its thread with the
  // player's, so the build below takes a breath wherever it has had the thread a while (`breathe`: the player's bar
  // keeps moving and its buttons answer), and the show's pipelines are made before the first frame and not by it
  // (the precompile, at the end). `step`: the load's steps as the browser's own marks, for scripts/loadtime.mjs and
  // the performance panel.
  const step = (name: string): void => { performance.mark(`load:${name}`); };
  const breathe = breather();
  const { sheet, grid: gridData, sheetLabel, gridLabel, map } = await loadSheetAndGrid(params, track);
  step("sheet");
  const sectionList = ((sheet as { sections?: { bar: number; bars: number; look: string; label?: string }[] }).sections ?? []).slice().sort((a, b) => a.bar - b.bar);
  const sheetName = params.get("sheet") ?? (params.get("gen") ? `gen:${track}` : `planner:${track}`);
  // the URL's scene, else the one the sheet is written for (the target shows: the house), else the default
  const sceneName = params.get("scene") ?? sheet.scene ?? "default";
  // `?crowd=lumps` draws the old crowd mass instead of the figures (for comparing; the scene's crowd piece names its own)
  const crowdStyle = params.get("crowd");
  // `?arms=0`: the figures without arms, as the owner first judged them (2026-11-11), for comparing
  // `?variety=0`: the grey crowd, every figure the far one, as it was until 2026-11-20 (src/crowd-look.ts: each
  // figure's own colours and hair, a person for the rows near the camera); `?person=0` the colours without the person
  const sceneFile = loadScene(await loadJson(sceneModules, "scenes", sceneName), sceneName, { crowd: crowdStyle === "lumps" || crowdStyle === "figures" ? crowdStyle : undefined, arms: params.get("arms") === "0" ? false : undefined, variety: params.get("variety") !== "0" ? undefined : false, balcony: params.get("hall") !== "0" && params.get("club") !== "0" && params.get("balcony") !== "0" ? CLUB.balcony : undefined });
  initShowPicker(sheetName, track);
  // a generated show's seed on the transport: the default is the track's own hash; typing another regenerates the show
  // with it (`?seed=`), so the owner can see how the song plays with another seed
  {
    const seedEl = $<HTMLInputElement>("seed");
    const gen = (sheet as { generated?: { seed?: number } }).generated;
    if (params.get("gen") && gen && typeof gen.seed === "number") {
      seedEl.value = String(gen.seed);
      seedEl.parentElement!.style.display = "";
      seedEl.title = params.get("seed") ? "the seed asked for (clear it for the track's own)" : "the track's own seed (its hash); type another and press Enter";
      seedEl.addEventListener("change", () => {
        const v = seedEl.value.trim();
        const g: GeneratedEntry = { track, scene: sceneName, title: track };
        location.search = generatedSearch(location.search, g, $<HTMLInputElement>("audio").checked, v === "" ? undefined : Number(v) >>> 0);
      });
    }
  }
  // what the wall's programmes read: the track's title (analysis/tracks.local.json through the dev server, else the
  // map's), the map's envelopes and loudness, and the decoded mix as a waveform envelope once it has loaded
  const wallSources: WallSources = {
    title: cleanTitle(map?.track?.title ?? track),
    envelopes: map?.envelopes?.db ?? null, hop: map?.envelopes?.hop_s ?? 0.1,
    loudness: map?.loudness?.momentary_lufs ?? null,
    waveform: null,
    notes: gridData.notes ?? null,
    lanes: gridData.lanes ?? null,
    chords: Array.isArray(map?.harmony?.chords) ? map.harmony.chords : null,
    // the generative programmes' seed when a cue gives none: the track's own hash, so every song has its own designs
    // and a replay or a re-render draws the same ones
    seed: trackSeed(map?.track?.source_sha256 ?? track),
  };
  try { const r = await fetch(`/api/track?track=${encodeURIComponent(track)}`).then((r) => r.json()); if (typeof r.title === "string" && r.title) wallSources.title = r.title; } catch { /* the map's title stands */ }
  // the track's album art for the wall (wall-cover.ts): from the gitignored work dir through the dev server (404 where the
  // track has none); it arrives while the page sets up, and the cover programmes draw nothing until it has
  const coverLoaded = loadCover(`/cover/${encodeURIComponent(track)}.png`).then((c) => { wallSources.cover = c; pokes++; }).catch((e) => console.warn("[wall] cover", e));
  if (!("gpu" in navigator)) { fatal("WebGPU is not available in this browser (navigator.gpu missing). The rig needs WebGPU; see rig/README.md."); return; }

  const canvas = $<HTMLCanvasElement>("rig");
  // (an export times its own loop: no timestamp queries)
  // edge smoothing (four samples a pixel in the scene's and the lasers' passes: three's passes take the renderer's):
  // on since 2026-11-20 (the owner, of the props page's switch: "we definitely want edge smoothing on by default if
  // we can afford it, it looks WAY better"; 0.3 to 0.7 ms of GPU a frame by the bench); `?aa=0` is without it, and so
  // is `?post=off`, the signed-off look, unless `aa=1` asks
  const smooth = params.get("aa") ? params.get("aa") === "1" : params.get("post") !== "off";
  const renderer = new WebGPURenderer({ canvas, antialias: smooth, trackTimestamp: !exportMode, powerPreference: "high-performance", forceWebGL: false });
  await renderer.init();
  step("device");
  const backend = (renderer as unknown as { backend: { isWebGPUBackend?: boolean; trackTimestamp?: boolean } }).backend;
  if (!backend.isWebGPUBackend) { fatal("This browser is not using the graphics card (WebGPU): restart it, or see docs/SETUP.md."); return; }
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  // three's frame: its passes (the scene, the lasers, the bloom) draw once a frame, and three counts a frame on the
  // browser's own frame tick (its animation loop), not on a render. A picture drawn twice in one tick (the two shots of
  // a dissolve) or many between two ticks (an export's frames) counts its own, or a pass drawn for the other is shown again
  const nodeFrame = (renderer as unknown as { _nodes: { nodeFrame: { update(): void } } })._nodes.nodeFrame;
  const renderOpts: RenderOptions = parseRenderOptions(params);
  renderer.toneMapping = TONE_MAPS[renderOpts.tone];
  renderer.toneMappingExposure = 1;
  const stats = new Stats();
  stats.gpuAvailable = !!backend.trackTimestamp;

  // the band's stage set (src/stage.ts) from the planner's `band` (a generated show; `?band=0` a bare stage), and its
  // players' close shots (src/band-cameras.ts: `close-<role>` from each mark) for the camera cues that cut to them, in
  // place before the show reads its cues (the house's middle shot where a player is not on the stage)
  const bandSet = sheet.band && params.get("band") !== "0" ? stageSet(sheet.band) : null;
  Object.assign(CAMERA_PRESETS, closeCameras(bandSet, CAMERA_PRESETS.mid ?? CAMERA_PRESETS.wide));
  const show: Show = buildShow(sheet, gridData);
  /** when the song's first sound is: every light dark till then (cues.ts OPENING) */
  const opening = openingOf(show), openFade = openingFade(show);
  step("cues");
  for (const w of show.warnings) console.warn("[cue sheet]", w);
  const look = sheet.look ?? {};

  const lights = new LightBuffer();
  lights.power = look.power ?? 40;
  // what the sheet's look sets of the grade: a `grade` cue moves each as a share of it (cues.ts Show.grade)
  const gradeBase = { laser: look.laser_power ?? GRADE_DEFAULTS.laser, bloom: look.bloom ?? GRADE_DEFAULTS.bloom, exposure: look.exposure ?? GRADE_DEFAULTS.exposure };
  // ... under the page's sliders, which hold what the look said until they are moved
  const gradeSet = { ...gradeBase };
  const graded = (track: { valueAt(t: number): number }, base: number, t: number): number => (base > 0 ? track.valueAt(t) / base : 1);
  lights.stress(Number(params.get("stress") ?? 0));
  const laserBuf = new LaserBuffer();
  laserBuf.power = look.laser_power ?? 20;
  // where laser beams land on the crowd (a scene with a crowd only: the default scene's passes stay as they were)
  const hitBuf = CROWD.on ? new HitBuffer() : null;
  // real shadows (src/shadows.ts; the owner, 2026-11-20: "lets do the fingers and real shadows"): the few lamps that
  // light the band most cast its shadows, on the deck, on the stage's objects and on the players themselves; a stage
  // with a band on it only. `?shadows=0`: none, every surface's shader as it was
  const shadows = bandSet && sheet.band && params.get("shadows") !== "0" ? new ShadowMaps() : null;
  // (a shadow's edge widens with the distance from what casts it; `?penumbra=0`: every edge the one width it had)
  if (shadows) shadows.widen = params.get("penumbra") !== "0";
  // the room rebuilt (src/room-detail.ts; the owner, 2026-11-20: "followed by the stage upgrades after that"): round-tube
  // trusses and each fixture drawn by its class, in the beams' light; `?room=0` draws the room as it was
  const roomBuilt = params.get("room") !== "0";
  const shineRoom = newRoom();
  // the band's light held (src/shine.ts HOLD: a player or the gear under every spot in the house takes no more than a
  // little over a follow spot's light); `?hold=0`: every lamp's light whole, as it was
  const hold = params.get("hold") !== "0";
  setHold(shineRoom, hold);
  // the scene's hall (src/hall.ts) and the room's own light in it (src/room-light.ts): `?hall=0` draws the scene in
  // the void it was in, `?ambient=0` lights nothing by the room's light (the floor and the steel as built)
  const hallPiece = sceneFile.pieces.find((p): p is Extract<typeof p, { type: "hall" }> => p.type === "hall") ?? null;
  // (two more soft lights for the big screens' own, where they hang: src/screens.ts screenGlows)
  const roomLight = hallPiece ? new RoomLight(hallBox(hallPiece, sceneFile.stage.floorY, CROWD.on ? { halfW: CROWD.halfW, zFrom: CROWD.zFrom, zTo: CROWD.zTo } : null), lights.capacity, params.get("screens") !== "0" && params.get("screenglow") !== "0" ? 2 : 0) : null;
  if (roomLight) roomLight.enabled = params.get("ambient") !== "0";
  const rig = new RigScene(lights, sceneFile, hitBuf, shadows, roomBuilt ? shineRoom : null, roomLight, params.get("hall") !== "0", params.get("club") !== "0", params.get("person") !== "0");
  step("room");
  await breathe();
  // the figures move with the music (crowd.ts): on the beat grid by the sheet's crowd energy (a sway on the bar, a bounce
  // on every beat, jumps that land on the beat, hands up, claps), each a little early or late and its own size;
  // `?crowdmove=0` holds them still
  // the band's stage set (src/stage.ts) from the planner's `band` (a generated show), in the show's own light; `?band=0`
  // leaves the stage bare. The band plays on it (src/band-rig.ts: the band spike's players, in the beams' light; the
  // owner, 2026-11-16: "lets get that fixed up and then we can test out getting it back into the main scene");
  // `?players=0` is the set alone, as before
  let bandRig: BandRig | null = null;
  // the stage's objects rebuilt (the fidelity pass, 2026-11-19; the drum kit the first: src/kit-detail.ts, then the
  // guitars and the amps: src/set-detail.ts, then the rest: src/set-pieces.ts; in the beams' light with their highlights, src/shine.ts); `?detail=0`
  // draws them as they were. A piece's small detail
  // (its rods, lugs and wing nuts) is drawn in a shot that starts within reach of it, and held or left out through
  // the shot's own moves (src/prop-geo.ts fineFrom).
  const detail = params.get("detail") !== "0";
  // the players rebuilt (2026-11-20, src/figure-detail.ts: a skin on a skeleton, a sculpted head, hair, hands that
  // hold what they play), in the same light; `?people=0` draws them as they were (capsules between joints)
  const people = params.get("people") !== "0";
  // the band's finish (src/finishes.ts): the kit's lacquer, the guitar's face, the bass's body and the wardrobe by the
  // kind of music (the song's family, from its tags, and its seed); `?finish=cherry` (or `0`) is the look every show
  // had, `?finish=<name>` any song in that finish
  const finish = finishOf(params.get("finish"), map as never, Number((sheet as { generated?: { seed?: number } }).generated?.seed) || 1);
  const peopleMade = new Map();
  // each player's cut by the kind of music (performer.ts CUTS_OF, src/head-detail.ts CUTS); `?cuts=0`: every player in
  // the hair they drew, as before 2026-11-20 (short, long or tied)
  const cuts = params.get("cuts") !== "0", musicKind = { family: familyOf(map as never), rock: rockOf(map as never) >= ROCK };
  // the filmed look (src/film.ts): the lens's ghosts, streaks and dirt, halation, grain, the corners and the operator's
  // hands, by the kind of music and the seed; `?film=0` the picture as it was, `?film=<name>` any song in that look
  const filmSeed = Number((sheet as { generated?: { seed?: number } }).generated?.seed) || 1;
  let film = filmOf(params.get("film"), map as never, filmSeed, musicKind.rock);
  const filmU = new FilmUniforms(); filmU.set(film);
  const filmDirt = film ? dirtTexture(filmSeed) : null;
  // what the players wear (src/wardrobe.ts, src/figure-wardrobe.ts): each one's own outfit, drawn with their
  // character; `?wardrobe=0`: the T-shirt, the jeans and the boots every player wore
  const wardrobe = params.get("wardrobe") !== "0";
  const rebuiltPlayer: NonNullable<ConstructorParameters<typeof BandRig>[5]>["figure"] = (role, drawn) => { const ch = wardrobe ? drawn : { ...drawn, outfit: PLAIN_OUTFIT }; return buildFigureDetail(personMaterials(lights, shineRoom, coloursOf(ch.tone, ch.hairTone, finish.shirts[role], ch.fem, finish.jeans, ch.outfit), peopleMade, shadows), personLook(role, cuts ? ch : { ...ch, cut: ch.hair })); };
  const propTex = detail && sheet.band && bandSet ? propTextures(finish) : null;
  const propMats = propTex ? propMaterials(lights, shineRoom, propTex, { shine: true, textures: true }, shadows, finish) : null;
  /** each rebuilt piece's small detail, and the piece's middle */
  const fines: { fine: { visible: boolean }; at: [number, number, number]; /** how far it is seen from, where that is not a piece's (a player's small detail) */ reach?: number }[] = [];
  const detailedKit = (at: readonly number[]) => {
    const k = buildKitDetail(propMats!);
    rugShadows(propTex!.rug, k.shadows);
    fines.push({ fine: k.fine, at: [at[0], at[1] + 0.8, at[2] + 0.4] });
    return k;
  };
  const detailedGuitar = (bass: boolean, at: readonly number[]) => {
    const g = guitarDetail(propMats!, bass);
    fines.push({ fine: g.userData.fine, at: [at[0], at[1] + 1.05, at[2]] });
    return g;
  };
  if (sheet.band && bandSet) {
    const set = bandSet, mats = rig.stageMaterials(), players = params.get("players") !== "0" && !!map;
    // the set drawn still: without what the band moves, and without what is rebuilt
    const rebuilt: GearKind[] = detail ? [...DETAIL_KINDS, "kit"] : [];
    const still = buildStage(set, mats, { skip: [...(players ? MOVING : []), ...rebuilt] });
    rig.scene.add(still);
    // (what casts a shadow: the set drawn still, the rebuilt backline, each player with what they hold, the kit)
    shadows?.cast(stillCaster(still));
    await breathe();
    // the rebuilt backline (and a guitar on its stand where no player holds it)
    if (detail) { const sd = buildSetDetail(set, propMats!, { kinds: DETAIL_KINDS.filter((k) => !players || !MOVING.includes(k)), across: SET.wall.across }); rig.scene.add(sd.group); fines.push(...sd.pieces); shadows?.cast(stillCaster(sd.group)); for (const p of sd.pieces) shadows?.targets.push({ at: p.at, r: SHADOW.ball.set, w: SHADOW.piece }); }
    // the cables on the deck (src/cables.ts): each mic's, wedge's, keyboard's and amp's, to a stage box at the
    // platform's corner; `?cables=0` a swept floor
    await breathe();
    if (detail && params.get("cables") !== "0") rig.scene.add(buildCables(set, { cable: propMats!.cable, box: propMats!.vinyl, tape: propMats!.cloth }).group);
    await breathe();
    if (players) {
      const drums = set.marks.drums;
      // the players built ahead of the band, each in a turn of the page's own (a rebuilt player is some 50 ms of
      // geometry, and the band's builder makes them all in one go): the band then takes each one made for the very
      // character it asks for, and builds any other itself
      const bandSeed = Number((sheet as { generated?: { seed?: number } }).generated?.seed) || 1;
      const made = new Map<string, { ch: string; figure: ReturnType<NonNullable<typeof rebuiltPlayer>> }>();
      if (people) for (const c of castOf(sheet.band, set, bandSeed, { kind: musicKind })) { made.set(c.role, { ch: JSON.stringify(c.character), figure: rebuiltPlayer!(c.role, c.character) }); await breathe(); }
      const playerMade: typeof rebuiltPlayer = (role, ch) => { const m = made.get(role); made.delete(role); return m && m.ch === JSON.stringify(ch) ? m.figure : rebuiltPlayer!(role, ch); };
      bandRig = new BandRig(sheet.band, set, carryKit(map as never), bandSeed, rig.bandMaterials(mats), { kind: musicKind, ...(detail ? { kit: drums ? () => detailedKit(drums.at) : undefined, guitar: detailedGuitar, stand: (g) => standDetail(propMats!, g, set), mic: () => micDetail(propMats!) } : {}), figure: people ? playerMade : undefined });
      rig.scene.add(bandRig.group);
      await breathe();
      // each player's small detail (src/figure-detail.ts SMALL), shown by the shot as a piece's is, from a player's own
      // reach; `?small=0`: never
      const small = params.get("small") !== "0";
      const smallOf = (fine: { visible: boolean } | undefined, at: readonly number[] | undefined, up: number) => { if (!fine) return; if (small && at) fines.push({ fine, at: [at[0], at[1] + up, at[2]], reach: PERSON_FINE }); else fine.visible = false; };
      for (const s of bandRig.seats) smallOf(s.figure.fine, set.marks[s.role]?.at, 1.1);
      smallOf(bandRig.drummer?.figure.fine, drums?.at, 0.9);
      if (shadows) {
        // each player a ball about their chest as they move (the band's `where`); a lamp's light on a chest earns it a map
        for (const s of bandRig.seats) shadows.cast({ root: s.group, at: () => bandWhere.get(s.role), r: SHADOW.ball.player }, { r: SHADOW.ball.chest });
        if (bandRig.drummer && drums) shadows.cast({ root: bandRig.drummer.group, at: [drums.at[0], drums.at[1] + 0.8, drums.at[2] + 0.4], r: SHADOW.ball.kit }, { r: SHADOW.ball.chest * 2 });
      }
    } else if (detail) {
      // the set alone: its kit, at rest
      for (const g of set.items) if (g.kind === "kit") { const k = detailedKit(g.at); k.group.position.set(g.at[0], g.at[1], g.at[2]); k.group.rotation.y = g.yaw; rig.scene.add(k.group); shadows?.cast(stillCaster(k.group), { r: SHADOW.ball.kit }); }
    }
    // what the lasers stop on (the owner, 2026-11-16: "give the band and all equipment clipping, so that the lasers hit
    // them, like the crowd"): the set's pieces, and the players' bodies each frame; `?clip=0` lets the beams through
    if (params.get("clip") !== "0") BAND.solids = setSolids(set);
  }
  step("band");
  await breathe();
  // the band's follow spots (src/band-spots.ts; the house's `band-spot` row): each on a player, up on the camera's close
  // shots of them and their solos; the rig aims them, and the sheet's band light (planner/src/rules/band-light.ts) gives
  // their level, colour, darks and accents where it has one; dark without a band on the stage
  const bandSpotHeads = HEADS.filter((h) => h.pair.lane === BAND_SPOT.cluster);
  const bandSpots = bandSet && sheet.band && bandSpotHeads.length && params.get("shots") !== "0" ? new BandSpots(bandSpotHeads, bandSet, leadsOf((sheet.camera ?? []) as never, (bar, beat) => show.grid.timeAt(bar, beat), sheet.band), show.bandLight, { lanes: show.lanes, notes: show.notes }) : null;
  const bandWhere = new Map<string, [number, number, number]>();
  // the crowd moves on the beat grid by the sheet's energy (crowd.ts; the planner's rules/crowd.ts), or by the map's
  // kick and loudness where the sheet has none
  const crowdMusic = CROWD.figures ? new CrowdMusic(show.lanes.kick ?? [], map?.loudness?.momentary_lufs ?? null, map?.loudness?.hop_s ?? 0.1, { grid: show.grid, crowd: show.crowd, beat: typicalBeat(show.grid.bars), opening: openingOf(show) }) : null;
  if (params.get("crowdmove") === "0") { CROWD.motion.bob = 0; CROWD.motion.sway = 0; }
  // the club's lighting operator plays the show (src/staff.ts): a press with the lights' big flashes, a slam on the drops
  {
    const drops: number[] = [];
    for (const c of (sheet as { crowd?: { cues: { bar: number; beat?: number; energy: number; fade_beats?: number }[] } }).crowd?.cues ?? []) {
      if ((c.fade_beats ?? 0) > 0 || c.energy < PLAY.drop) continue;
      try { drops.push(show.grid.timeAt(c.bar, c.beat ?? 1)); } catch { /* off the grid */ }
    }
    rig.setStaffCues(staffCues([...show.pairs.values()].map((ch) => ch.accent.accents), drops));
    // `?staff=0`: the club without its people (`?balcony=0`: nobody on the balcony)
    if (rig.staff && params.get("staff") === "0") rig.staff.group.visible = false;
    // what the lasers stop on in the club: the balcony, its stairs and the club's people (`?clip=0` lets them through)
    if (params.get("clip") !== "0") { VENUE.hall = rig.hall?.solids ?? null; VENUE.people = rig.staff?.group.visible ? rig.staff.bodies : null; }
  }
  // additive emitters (lasers, cone-fallback beams) live in their own scene, drawn after the fog composite
  const fx = new Scene();
  const cones = new ConeBeams();
  cones.mesh.visible = false;
  fx.add(cones.mesh);
  // the scene's opaque surfaces hide the laser cores and dots (a scene with a crowd; `?occlude=0` off at load, or __rig.features)
  const occlusion = CROWD.on ? new FxOcclusion() : null;
  const lasers = new LaserFans(laserBuf, hitBuf, occlusion);
  fx.add(lasers.mesh);
  fx.add(lasers.sheets);
  const crowdHits = hitBuf ? new CrowdHits(hitBuf, occlusion) : null;
  if (crowdHits) fx.add(crowdHits.mesh);
  // the DJ booth's screen and its gear lit (src/booth-screen.ts, src/booth-decks.ts; the owner, 2026-11-16: "all of them
  // in rotation"): an electronic song's booth; `?booth=0` leaves them dark
  const boothItem = bandSet?.items.find((g) => g.kind === "booth");
  // the room feed (src/room-feed.ts), the screen's room look: the room from over the kit, drawn while that look shows
  // (benched 2026-11-16: about 0.1 ms of the GPU's render a frame, in the bench's spread). `?roomfeed=0` leaves the look
  // out, `2` draws the lasers into it too (thinner than its LEDs), `&feedevery=n` every nth frame
  const feedMode = Number(params.get("roomfeed") ?? 1);
  const feed = boothItem && params.get("booth") !== "0" && feedMode > 0 && CAMERA_PRESETS.reverse ? new RoomFeed(CAMERA_PRESETS.reverse, Math.max(1, Number(params.get("feedevery")) || 1)) : null;
  const feedScreens: { visible: boolean }[] = [];
  const boothU = { level: uniform(0), feed: uniform(0), flip: uniform(Number(params.get("feedflip") ?? 0)) };
  let boothScreen: BoothScreen | null = null, boothDecks: BoothDecks | null = null, boothStrip: BoothStrip | null = null;
  if (boothItem && params.get("booth") !== "0") {
    const barTime = (b: number) => (show.grid.has(b) ? show.grid.bar(b).start : show.grid.has(b - 1) ? show.grid.bar(b - 1).end : b < 0 ? show.window.start : show.window.end);
    const beatsIn = (t0: number, t1: number) => { const out: number[] = []; for (let k = Math.ceil(show.grid.beatOf(t0)); k <= Math.floor(show.grid.beatOf(t1)) && out.length < 64; k++) out.push(show.grid.timeOfBeat(k)); return out; };
    boothScreen = new BoothScreen({
      sections: sectionList, timeOfBar: barTime, beatsIn, seed: Number((sheet as { generated?: { seed?: number } }).generated?.seed) || wallSources.seed || 1, title: wallSources.title,
      envelopes: wallSources.envelopes, hop: wallSources.hop, notes: wallSources.notes as never, lanes: wallSources.lanes as never, jumps: sheet.band?.cues?.jumps ?? [], feed: !!feed,
    });
    const screen = new Mesh(new PlaneGeometry(BOOTH.size[0], BOOTH.size[1]), rig.boothScreenMaterial(boothScreen.texture, feed?.target.texture ?? null, [BOOTH.w, BOOTH.h], boothU));
    screen.position.set(boothItem.at[0], boothItem.at[1] + BOOTH.centreY, boothItem.at[2] + BOOTH.front); screen.rotation.y = boothItem.yaw;
    rig.scene.add(screen);
    // (the screen is not drawn into the feed it shows)
    feedScreens.push(screen);
    boothDecks = new BoothDecks({ at: boothItem.at, yaw: boothItem.yaw }, { led: rig.boothLedMaterial(), screen: (tex) => rig.boothLaptopMaterial(tex) }, { lanes: wallSources.lanes as never, loudness: wallSources.loudness, envelopes: wallSources.envelopes, hop: wallSources.hop });
    rig.scene.add(boothDecks.group);
    shadows?.cast(stillCaster(boothDecks.group));
    // the riser's LED strip (src/booth-strip.ts): along its top front edge, the wall's colour, a pulse out from the
    // middle on each kick; `?strip=0` the riser's face dark, as it was
    const riser = bandSet?.items.find((g) => g.kind === "booth-riser");
    if (riser?.size && params.get("strip") !== "0") {
      boothStrip = new BoothStrip({ at: riser.at, yaw: riser.yaw, size: riser.size }, rig.boothLedMaterial(), { lanes: wallSources.lanes as never, loudness: wallSources.loudness, envelopes: wallSources.envelopes, hop: wallSources.hop });
      rig.scene.add(boothStrip.group);
    }
  }

  // the big screens (src/screens.ts): a screen each side of the stage showing the band close, from a camera of its own
  // that cuts by what the music does, and the wall taking the same picture through the solos and the sung choruses'
  // second halves; the look by the kind of music and the seed; `?screens=0` none, `?wallfeed=0` the side screens alone,
  // `?screenlook=<name>` any song in that look
  const screensOn = params.get("screens") !== "0" && !!rig.hall;
  const screenFeed = screensOn ? new ScreenFeed() : null;
  const screenLook = screenOf(params.get("screenlook"), map as never, filmSeed, musicKind.rock);
  rig.screenU.set(screenLook, showHues((sheet as { looks?: never }).looks));
  if (params.get("screenflip") === "0") rig.screenU.flip.value = 0;
  type Member = { role: string; lane: string; also?: string[]; sings?: boolean };
  const members = ((sheet.band as { members?: Member[] } | undefined)?.members ?? []);
  const singer = members.some((m) => m.role === "vocals" || m.sings);
  const lane = (l: string): number[][] => { const n = (map as { parts?: Record<string, { notes?: unknown; events?: unknown }> } | null)?.parts?.[l]; return (Array.isArray(n?.notes) ? n!.notes : Array.isArray(n?.events) ? n!.events : []) as number[][]; };
  const screenSpans = screensOn && params.get("wallfeed") !== "0" ? wallSpans((sheet.band as { cues?: never } | undefined)?.cues, singer, show.window.end - show.window.start) : [];
  const screenTakes = screensOn ? feedTakes({
    start: show.window.start, end: show.window.end,
    bars: (((map as { grid?: { bars?: { start: number }[] } } | null)?.grid?.bars) ?? []).map((b) => b.start),
    vocals: singer ? lane("vocals").filter((n) => n.length >= 2).map((n) => [n[0], Math.max(n[1], n[0] + 0.15)] as [number, number]) : null,
    parts: [
      ...members.filter((m) => m.role !== "vocals").map((m) => ({ role: m.role, onsets: [m.lane, ...(m.also ?? [])].flatMap((l) => lane(l).map((n) => n[0])) })),
      ...(bandSet?.marks.drums ? [{ role: "drums", onsets: ["snare", "toms", "cymbals"].flatMap((k) => lane(k).map((e) => e[0])), busy: FEED.drums }] : []),
    ],
    leads: sheet.band ? leadsOf((sheet.camera ?? []) as never, (bar, beat) => show.grid.timeAt(bar, beat), sheet.band) as Map<string, [number, number][]> : new Map(),
    shots: new Set(Object.keys(CAMERA_PRESETS)),
  }) : [];
  // (their light: the feed's mean in its look, read back a few times a second, lights the room before each screen
  // and colours the wall's own lights while the wall shows the feed)
  const screenPlaces = screensOn ? sidePlaces(rig.hall!.plan.halfW) : [];
  const screenMeter = screenFeed && params.get("screenglow") !== "0" ? new ScreenMeter(rig.screenU) : null;
  const wallWin = Math.min(1, 16 / 9 / ((2 * STAGE.wallHalfW) / Math.max(1e-3, STAGE.wallTop - STAGE.wallBottom)));
  if (screensOn) {
    const face = new MeshBasicNodeMaterial();
    face.colorNode = screenColour(rig.screenU, uv(), [FEED_SIZE.w, FEED_SIZE.h]);
    const dark = new MeshBasicNodeMaterial({ color: 0x08080a });
    for (const p of screenPlaces) {
      const g = new Group(); g.position.set(...p.at); g.rotation.y = p.yaw;
      g.add(new Mesh(new PlaneGeometry(p.w, p.h), face));
      const frame = new Mesh(new BoxGeometry(p.w + 2 * SIDE.frame, p.h + 2 * SIDE.frame, SIDE.deep), dark); frame.position.z = -SIDE.deep / 2 - 0.01; g.add(frame);
      // hung on two rods from the steel
      const top = p.h / 2 + SIDE.frame, rod = Math.max(0.5, rig.hall!.plan.rigY - (p.at[1] + top));
      for (const k of [-1, 1]) { const r = new Mesh(new CylinderGeometry(0.025, 0.025, rod, 6), dark); r.position.set(k * SIDE.rods, top + rod / 2, -SIDE.deep / 2); g.add(r); }
      rig.scene.add(g);
      // the lasers stop on it (its frame's box), as on the balcony (`?clip=0` lets them through)
      if (params.get("clip") !== "0") {
        const solids = VENUE.hall ?? (VENUE.hall = new Solids());
        g.updateMatrixWorld(true);
        solids.part(solids.items.length, new Box3(new Vector3(-p.w / 2 - SIDE.frame, -p.h / 2 - SIDE.frame, -SIDE.deep - 0.01), new Vector3(p.w / 2 + SIDE.frame, p.h / 2 + SIDE.frame, 0)), g.matrixWorld);
      }
    }
  }

  const camera = new PerspectiveCamera(48, W / H, 0.5, 200);
  camera.position.set(...CAMERA_PRESETS.wide.pos);
  camera.lookAt(...CAMERA_PRESETS.wide.look);

  // post: scene pass -> (froxel composite | passthrough) + bloom
  const post = new RenderPipeline(renderer);
  const scenePass = pass(rig.scene, camera);
  const sceneColor = scenePass.getTextureNode();
  const viewZ = scenePass.getViewZNode();
  const fxPass = pass(fx, camera);
  const fxColor = fxPass.getTextureNode();
  occlusion?.setDepth(scenePass.getTexture("depth"));
  let fog: FroxelFog | null = null;
  let mode: Mode = "froxel";
  let bloomNode: ReturnType<typeof bloom> | null = null;
  // the dissolve: during a camera cut's crossfade the outgoing shot is drawn first, into one of two targets (the
  // final image, tone-mapped and encoded, as the canvas would get it), and the incoming shot's output mixes it in at
  // `dissolveAlpha`. Two targets so the shot being drawn never samples itself.
  const snapRT = [0, 1].map(() => { const rt = new RenderTarget(W, H, { depthBuffer: false }); rt.texture.colorSpace = LinearSRGBColorSpace; return rt; });
  let snapCur = 0;
  /** the cut the kept picture of an outgoing shot was drawn for, and when (cues.ts outgoingDue) */
  let snapOf: { cut: number; t: number } | null = null;
  const snapNode = textureNode(snapRT[0].texture);
  const dissolveAlpha = uniform(0);
  // the output dither's strength (0 = off: the signed-off output to the bit)
  const ditherU = uniform(0);
  const features: Features = { laserFog: true, structure: true, cull: params.get("cull") !== "0", laserCull: params.get("lasercull") !== "0", stress: lights.lit > lights.count ? lights.lit : 0, wallLight: true, hits: params.get("hits") !== "0", occlude: params.get("occlude") !== "0" };

  function parseDims(s: string): FroxelDims { const [nx, ny, nz] = s.split("x").map(Number); return { nx, ny, nz }; }

  function buildOutput() {
    let base: AnyNode;
    if (mode === "froxel") {
      if (!fog) {
        // (`?hazeshadows=1`: the band's shadows in the air too, from the lamps' maps; without, on the surfaces alone
        // and the haze's kernel as it was: built 2026-11-20 and left off, for what it costs and how little it shows)
        fog = new FroxelFog(parseDims($<HTMLSelectElement>("grid").value), lights, laserBuf, { cullCones: features.cull, cullLasers: features.laserCull, crowd: CROWD.on, shadows: params.get("hazeshadows") === "1" ? shadows : null });
        fog.u.floorY.value = STAGE.floorY; fog.u.wallZ.value = STAGE.wallZ; fog.u.wallHalfW.value = STAGE.wallHalfW; fog.u.wallTop.value = STAGE.wallTop;
        fog.u.crowdHalfW.value = CROWD.halfW; fog.u.crowdZFrom.value = CROWD.zFrom; fog.u.crowdZTo.value = CROWD.zTo; fog.u.crowdTop.value = CROWD.top;
        fog.u.softStructure.value = renderOpts.softHaze ? 1 : 0; fog.u.dither.value = renderOpts.dither ? 1 : 0; fog.u.smooth.value = renderOpts.hazeSmooth ? 1 : 0;
      }
      base = fog.composite(sceneColor, viewZ);
    } else {
      base = sceneColor.rgb;
    }
    base = base.add(fxColor.rgb);   // emitters drawn after the fog composite (they carry their own extinction)
    const bs = BLOOM_SETTINGS[renderOpts.bloom];
    bloomNode = bloom(base, $<HTMLInputElement>("bloom").valueAsNumber, bs.radius, bs.threshold);
    (bloomNode as unknown as { smoothWidth: { value: number } }).smoothWidth.value = bs.knee;
    // the tone mapping and the output encoding done here rather than by the pipeline, so the outgoing shot of a
    // dissolve (already encoded) mixes in after them
    post.outputColorTransform = false;
    // (the filmed look's lens light is light: before the tone map, each shot its own; its grain and its corners over
    // the mix of a dissolve's two shots, the outgoing one drawn without them)
    const shown = renderOutput(filmDirt ? base.add(bloomNode).add(filmLens(bloomNode, filmDirt, filmU)) : base.add(bloomNode));
    const mixed = mix(shown.rgb, snapNode.rgb, dissolveAlpha);
    // the dither: two interleaved-gradient samples make a triangular +-1 LSB noise on the 8-bit output (zero when off)
    const tri = interleavedGradientNoise(screenCoordinate.xy).add(interleavedGradientNoise(screenCoordinate.xy.add(vec2(47.3, 17.9)))).sub(1);
    post.outputNode = vec4((filmDirt ? filmFinish(mixed, filmU) : mixed).add(tri.mul(ditherU.div(255))), 1);
    post.needsUpdate = true;
    cones.mesh.visible = mode === "cones";
  }

  /** Apply the render-quality options (a tone map change rebuilds the output; the rest are uniforms). */
  function setRender(o: Partial<RenderOptions>): RenderOptions {
    const toneChanged = o.tone !== undefined && o.tone !== renderOpts.tone;
    Object.assign(renderOpts, o);
    renderer.toneMapping = TONE_MAPS[renderOpts.tone];
    ditherU.value = renderOpts.dither ? 1 : 0;
    if (fog) { fog.u.softStructure.value = renderOpts.softHaze ? 1 : 0; fog.u.dither.value = renderOpts.dither ? 1 : 0; fog.u.smooth.value = renderOpts.hazeSmooth ? 1 : 0; }
    lasers.u.aa.value = renderOpts.lineAA ? 1 : 0;
    if (bloomNode && !toneChanged) {
      const bs = BLOOM_SETTINGS[renderOpts.bloom], b = bloomNode as unknown as { threshold: { value: number }; radius: { value: number }; smoothWidth: { value: number } };
      b.threshold.value = bs.threshold; b.radius.value = bs.radius; b.smoothWidth.value = bs.knee;
    }
    if (toneChanged) buildOutput();
    return { ...renderOpts };
  }

  function setMode(m: Mode) { mode = m; $<HTMLSelectElement>("mode").value = m; buildOutput(); }
  function setGrid(s: string) { fog?.dispose(); fog = null; if (mode === "froxel") buildOutput(); }
  function setFeatures(f: Partial<Features>) {
    Object.assign(features, f);
    laserBuf.enabled = features.laserFog;
    lights.wallEnabled = features.wallLight;
    if (hitBuf) hitBuf.enabled = features.hits;
    if (occlusion) occlusion.on.value = features.occlude ? 1 : 0;
    $<HTMLInputElement>("laserfog").checked = features.laserFog;
    lights.stress(features.stress);
    if (fog && (fog.cullCones !== features.cull || fog.cullLasers !== features.laserCull)) { fog.dispose(); fog = null; if (mode === "froxel") buildOutput(); }   // the cull is compiled into the scatter kernel
  }

  // --- UI ----------------------------------------------------------------------------------------------
  const sliders: Record<string, { el: HTMLInputElement; apply: (v: number) => void; fmt?: (v: number) => string }> = {
    haze: { el: $("haze"), apply: (v) => { hazeScale = v; }, fmt: (v) => v.toFixed(3) },
    structure: { el: $("structure"), apply: (v) => { structureScale = v; }, fmt: (v) => `x${v.toFixed(2)}` },
    nscale: { el: $("nscale"), apply: (v) => { noiseScaleOverride = v; }, fmt: (v) => `${v.toFixed(1)} m` },
    bloom: { el: $("bloom"), apply: (v) => { gradeSet.bloom = v; if (bloomNode) (bloomNode.strength as { value: number }).value = v; } },
    exposure: { el: $("exposure"), apply: (v) => { gradeSet.exposure = v; renderer.toneMappingExposure = v; } },
    power: { el: $("power"), apply: (v) => { lights.power = v; } },
    laserpower: { el: $("laserpower"), apply: (v) => { gradeSet.laser = v; laserBuf.power = v; } },
    phaseg: { el: $("phaseg"), apply: (v) => { phaseG = v; } },
  };
  let hazeScale = 1, structureScale = 1, noiseScaleOverride = 0, phaseG = look.phase_g ?? 0.3;
  const init: Record<string, number> = {
    haze: 1, structure: 1, nscale: 0, bloom: look.bloom ?? 0.5, exposure: look.exposure ?? 1, power: look.power ?? 40, laserpower: look.laser_power ?? 20, phaseg: phaseG,
  };
  cones.u.gain.value = 1; lasers.u.gain.value = 1;
  sliders.haze.el.min = "0"; sliders.haze.el.max = "3"; sliders.haze.el.step = "0.05"; sliders.haze.fmt = (v) => `x${v.toFixed(2)}`;
  sliders.nscale.fmt = (v) => (v > 0 ? `${v.toFixed(1)} m` : "cue");
  sliders.power.el.max = "400";
  for (const [k, s] of Object.entries(sliders)) {
    s.el.value = String(init[k]);
    const show = () => { $(`${k}-v`).textContent = (s.fmt ?? ((v: number) => v.toFixed(2)))(s.el.valueAsNumber); };
    s.el.addEventListener("input", () => { s.apply(s.el.valueAsNumber); show(); });
    s.apply(s.el.valueAsNumber); show();
  }
  $<HTMLSelectElement>("mode").addEventListener("change", (e) => setMode((e.target as HTMLSelectElement).value as Mode));
  $<HTMLSelectElement>("grid").addEventListener("change", (e) => setGrid((e.target as HTMLSelectElement).value));
  $<HTMLInputElement>("laserfog").addEventListener("change", (e) => setFeatures({ laserFog: (e.target as HTMLInputElement).checked }));
  $("shot").addEventListener("click", () => requestShot());
  $("bench").addEventListener("click", () => stats.startBench(5000));
  $("hideui").addEventListener("click", () => toggleUI());
  // The transport plays the sheet's whole window (the planner's: the whole song) and seeks anywhere in it; the loop
  // checkbox loops a bar range, by default the window (`?bars=132-139` or the two inputs narrow it).
  const loopRange = { from: show.window.firstBar, to: show.window.lastBar, start: show.window.start, end: show.window.end };
  const loopFromEl = $<HTMLInputElement>("loop-from"), loopToEl = $<HTMLInputElement>("loop-to");
  function setLoopRange(from: number, to: number): void {
    const lo = Math.max(show.window.firstBar, Math.min(from, to)), hi = Math.min(show.window.lastBar, Math.max(from, to));
    if (!show.grid.has(lo) || !show.grid.has(hi)) return;
    loopRange.from = lo; loopRange.to = hi; loopRange.start = show.grid.bar(lo).start; loopRange.end = show.grid.bar(hi).end;
    loopFromEl.value = String(lo); loopToEl.value = String(hi);
  }
  for (const el of [loopFromEl, loopToEl]) { el.min = String(show.window.firstBar); el.max = String(show.window.lastBar); }
  const barsParam = /^(\d+)-(\d+)$/.exec(params.get("bars") ?? "");
  setLoopRange(barsParam ? Number(barsParam[1]) : show.window.firstBar, barsParam ? Number(barsParam[2]) : show.window.lastBar);
  const onLoopInput = () => { if (loopFromEl.valueAsNumber >= 0 && loopToEl.valueAsNumber >= 0) setLoopRange(loopFromEl.valueAsNumber, loopToEl.valueAsNumber); };
  loopFromEl.addEventListener("change", onLoopInput); loopToEl.addEventListener("change", onLoopInput);

  // `started`: the stage stays dark until the show is first played or seeked (the owner, 2026-11-08: "when the song
  // hasn't started, it should be a dark stage, nothing lit until after it starts"); the page opens paused on the
  // first bar's downbeat, where a show has already begun (a title fading in, the first note on a laser)
  // (`?cam=<preset>`: the show from one of the scene's cameras throughout, as the page's camera buttons hold it: for
  // the bench, whose rows are otherwise timed from the show's own shots)
  const transport = { t: loopRange.start, playing: false, started: false, loop: true, manualCamera: (params.get("cam") && params.get("cam")! in sceneFile.cameras ? params.get("cam") : null) as string | null };
  // (`&camtrack=` -1 to 1 and `&camlift=` 0 to 1 with `?cam=`: that camera held where it travels along its track and up
  // its crane, src/rig.ts cameraPlace: the bench's rows for the camera's travel, 2026-11-21)
  if (transport.manualCamera && (params.has("camtrack") || params.has("camlift"))) {
    const base = CAMERA_PRESETS[transport.manualCamera], name = `${transport.manualCamera}@travel`;
    CAMERA_PRESETS[name] = { pos: cameraPlace(base, 0, Number(params.get("camtrack") ?? 0), Number(params.get("camlift") ?? 0)), look: [...base.look], fov: base.fov };
    transport.manualCamera = name;
  }
  $("play").addEventListener("click", () => togglePlay());
  $<HTMLInputElement>("loop").addEventListener("change", (e) => { transport.loop = (e.target as HTMLInputElement).checked; });
  const seek = $<HTMLInputElement>("seek");
  seek.addEventListener("input", () => { setTime(show.window.start + seek.valueAsNumber * (show.window.end - show.window.start)); });

  // optional audio: the track's decoded mix, if the work dir is present (times are the song's own, so the grid
  // and the audio agree whichever sheet plays)
  let audio: HTMLAudioElement | null = null;
  let waveformLoaded: Promise<unknown> = Promise.resolve();
  const audioBox = $<HTMLInputElement>("audio");
  try {
    const r = await fetch(`/api/audio?track=${encodeURIComponent(track)}`).then((r) => r.json());
    if (r.available) {
      // (the player plays the audio itself: this page then only reads the mix for the wall's waveform)
      // (and an export takes the mix from the work dir itself, when it muxes)
      if (!host && !exportMode) { audio = new Audio(`/audio/${track}.wav`); audio.preload = "auto"; }
      $("audio-state").textContent = `audio: ${track}/mix.wav available`;
      // the wall's waveform programme reads the decoded mix; until it has decoded, the map's envelope stands in
      waveformLoaded = decodeWaveform(`/audio/${track}.wav`).then((w) => { wallSources.waveform = w; }).catch((e) => console.warn("[wall] waveform", e));
    } else { audioBox.disabled = true; $("audio-state").textContent = `audio: no mix.wav for ${track} (work dir not found)`; }
  } catch { audioBox.disabled = true; }
  // `?audio=1` opens with the audio box ticked (the show picker carries it from show to show)
  if (audio && params.get("audio") === "1") audioBox.checked = true;
  audioBox.addEventListener("change", () => { if (!audioBox.checked && audio) audio.pause(); else if (audioBox.checked && audio && transport.playing) { audio.currentTime = transport.t; audio.play().catch(() => {}); } });

  function togglePlay() {
    transport.playing = !transport.playing;
    if (transport.playing) transport.started = true;
    $("play").textContent = transport.playing ? "pause" : "play";
    if (audio && audioBox.checked) { if (transport.playing) { audio.currentTime = transport.t; audio.play().catch(() => {}); } else audio.pause(); }
  }
  function setTime(t: number) { transport.t = t; transport.started = true; if (audio && audioBox.checked) audio.currentTime = t; }
  function toggleUI() { for (const id of ["panel", "transport", "overlay"]) $(id).classList.toggle("hidden"); }

  buildOutput();
  setRender({});
  step("built");
  // The show's pipelines, made before its first frame (three's own precompile: Renderer.compileAsync, by way of each
  // pass's). Left to the first frame, every material's shader is written on the page's thread in one piece (some
  // 0.5 s for a band's show) and its pipeline is then compiled on the graphics process's own main thread, which draws
  // every page of the browser: a show's hundred pipelines held the whole window still for 1 to 5 s. The precompile
  // writes the shaders a few at a time, a frame between, and asks for the pipelines the way that compiles them on the
  // graphics process's other threads; the haze's three compute pipelines likewise. What it does not reach (the bloom's
  // small passes, the output's, a lamp's first shadow map, a material first seen later) is built where it is first
  // drawn, as before. `?precompile=0`: everything by the first frame, as it was.
  if (params.get("precompile") !== "0") {
    // (three rests on a frame between slices: a frame or a timer, for a page that is offered no frames)
    const back = framesOrTimer(window);
    type Precompiled = { compileAsync(r: unknown): Promise<void> };
    try {
      if (fog && mode === "froxel") await (renderer as unknown as { compileComputeAsync(nodes: unknown[]): Promise<void> }).compileComputeAsync((fog as FroxelFog).computes);
      await (scenePass as unknown as Precompiled).compileAsync(renderer);
      await (fxPass as unknown as Precompiled).compileAsync(renderer);
    } catch (e) { console.warn("[precompile] left to the first frame:", e); } finally { back(); }
  }
  step("compiled");
  // (the page's handle only now: a script that finds `__rig` finds the frames running, as it always has)
  let shotName: string | null = null;
  function requestShot(name?: string) { shotName = name ?? `shot-${Date.now()}`; }
  /** the player's notes (the owner, 2026-12-04: "Start with notes"): small JPEGs of the next frame drawn, `width` wide */
  const captures: { width: number; done: (url: string | null) => void }[] = [];
  const capture = (width = 640): Promise<string | null> => new Promise((done) => captures.push({ width: Math.max(64, Math.min(1920, Math.round(width))), done }));
  /** the show's camera cuts, in time, with the planner's word for each (a note says what was on screen) */
  let cutTimes: { t: number; preset: string | null; note: string | null }[] | null = null;
  // the free camera (src/free-camera.ts): flown from where the shot was, kept in the hall, its view the preset `free`
  let flight: FreeFlight | null = null, flightAt = performance.now(), freeWorld: FreeWorld | null = null, dragging: number | null = null;
  const worldOf = (): FreeWorld => (freeWorld ??= houseWorld({
    hall: hallPiece ? { halfWidth: hallPiece.halfWidth, from: hallPiece.from, to: hallPiece.to, height: hallPiece.height } : { halfWidth: 30, from: STAGE.wallZ - 2, to: 60, height: 18 },
    floorY: STAGE.floorY, apronZ: STAGE.apronZ, crowdFrom: CROWD.on ? CROWD.zFrom : STAGE.apronZ,
    balcony: hallPiece && params.get("club") !== "0" ? CLUB.balcony : null,
    solids: BAND.solids,
  }));
  /** Fly from a pose, or from the shot on screen. */
  const freeOn = (pose?: FreePose | null) => {
    const p = pose ?? poseFrom([camera.position.x, camera.position.y, camera.position.z], [look3.x, look3.y, look3.z], camera.fov);
    flight = new FreeFlight(p, worldOf());
    CAMERA_PRESETS.free = flight.view();
    transport.manualCamera = "free";
    pokes++;
  };
  /** Hold a camera (a preset's name; "free" flies; null is the show's own). */
  const holdCamera = (name: string | null) => {
    if (name === "free") return freeOn();
    flight = null; dragging = null;
    transport.manualCamera = name && name in CAMERA_PRESETS ? name : null;
    pokes++;
  };
  // looking round while a button is held and dragged; the wheel zooms
  const flyingNow = () => (transport.manualCamera === "free" ? flight : null);
  if (host) window.addEventListener("pointerdown", () => host.pointer?.(), true);
  window.addEventListener("pointerdown", (e) => {
    if (!flyingNow() || (e.target instanceof HTMLElement && e.target.closest("button, input, select, a, #ui, #panel"))) return;
    dragging = e.pointerId;
    try { (e.target as Element).setPointerCapture?.(e.pointerId); } catch { /* the pointer is gone */ }
    e.preventDefault();
  });
  window.addEventListener("pointermove", (e) => { const f = flyingNow(); if (!f || dragging !== e.pointerId) return; f.turn(e.movementX, e.movementY); pokes++; });
  const endDrag = (e: PointerEvent) => { if (dragging === e.pointerId) dragging = null; };
  window.addEventListener("pointerup", endDrag); window.addEventListener("pointercancel", endDrag);
  window.addEventListener("contextmenu", (e) => { if (flyingNow()) e.preventDefault(); });
  window.addEventListener("wheel", (e) => { const f = flyingNow(); if (!f) return; e.preventDefault(); f.zoom(e.deltaY); pokes++; }, { passive: false });
  window.addEventListener("keyup", (e) => { if (flight?.key(e.code, false)) e.preventDefault(); });
  window.addEventListener("blur", () => { flight?.release(); dragging = null; });

  const momentAt = () => {
    const t = transport.t;
    const { bar, beat } = show.grid.locate(t);
    cutTimes ??= ((sheet as { camera?: { bar: number; beat?: number; params?: { move?: string; preset?: string }; note?: string }[] }).camera ?? [])
      .filter((c) => c.params?.move === "cut" && typeof c.params.preset === "string")
      .map((c) => { let at = NaN; try { at = show.grid.timeAt(c.bar, c.beat ?? 1); } catch { /* off the grid */ } return { t: at, preset: c.params!.preset ?? null, note: c.note ?? null }; })
      .filter((c) => Number.isFinite(c.t)).sort((a, b) => a.t - b.t);
    const held = transport.manualCamera;
    const cut = held ? null : [...cutTimes].reverse().find((c) => c.t <= t + 1e-3) ?? null;
    const planner = (sheet as { planner?: { name?: string; version?: string } }).planner;
    return {
      t, bar: bar ? bar.i : null, beat: bar ? beat : null,
      seed: (sheet as { generated?: { seed?: number } }).generated?.seed ?? null,
      planner: planner ? `${planner.name ?? "planner"} ${planner.version ?? ""}`.trim() : null,
      shot: held ? { preset: held, note: null, held: true } : { preset: cut?.preset ?? "wide", note: cut?.note ?? null, held: false },
    };
  };
  (window as unknown as { __rig: unknown }).__rig = {
    /** the filmed look: its name, or another put on (a name from film.ts FILMS; anything else: none, the picture as it
     *  was but for the passes, which a page drawn with `?film=0` has not got) */
    film: (name?: string) => { if (name !== undefined) { film = name in FILMS ? FILMS[name as FilmName] : null; filmU.set(film); } return film?.name ?? null; },
    /** tuning: any of the film's uniforms by name (film-nodes.ts FilmUniforms), numbers or [r, g, b] */
    filmTune: (o: Record<string, number | [number, number, number]>) => { for (const [k, v] of Object.entries(o)) { const u = (filmU as unknown as Record<string, { value: { set?: (...a: number[]) => void } | number }>)[k]; if (!u) continue; if (Array.isArray(v)) (u.value as { set: (...a: number[]) => void }).set(...v); else u.value = v; } },
    /** the big screens: their look, the feed's takes and the wall's spans (src/screens.ts), and the take on now */
    screens: () => ({ look: screenLook.name, takes: screenTakes, wall: screenSpans, now: takeAt(screenTakes, transport.t), drawn: screenFeed?.drawn ?? 0, mean: screenMeter ? [...screenMeter.mean] : null, reads: screenMeter?.reads ?? 0 }),
    /** tuning: any of the screens' uniforms by name (screen-nodes.ts ScreenUniforms) */
    screenTune: (o: Record<string, number>) => { for (const [k, v] of Object.entries(o)) { if (k === "glow") SCREEN_GLOW.share = v; const u = (rig.screenU as unknown as Record<string, { value: number } | undefined>)[k]; if (u && typeof u.value === "number") u.value = v; } },
    shot: (name: string) => requestShot(name), setMode, setGrid: (s: string) => { $<HTMLSelectElement>("grid").value = s; setGrid(s); },
    play: () => { if (!transport.playing) togglePlay(); }, pause: () => { if (transport.playing) togglePlay(); }, seek: setTime,
    bench: (ms: number) => stats.startBench(ms), camera: (p: string | null) => holdCamera(p), window: show.window,
    /** the cameras to choose from: the house's, and the players' close shots on this stage; and the one held */
    cameras: () => ({ house: Object.keys(sceneFile.cameras), band: Object.keys(bandSet?.marks ?? {}).filter((r) => `close-${r}` in CAMERA_PRESETS), held: transport.manualCamera }),
    /** fly, from a pose (a song before's, the player keeps it) or from the shot on screen */
    free: (pose?: FreePose | null) => freeOn(pose),
    /** where the free camera is, while it flies */
    freePose: (): FreePose | null => (flight && transport.manualCamera === "free" ? { pos: [...flight.pose.pos], yaw: flight.pose.yaw, pitch: flight.pose.pitch, fov: flight.pose.fov } : null),
    /** a movement key from the player's page: whether the free camera took it */
    freeKey: (code: string, down: boolean) => { const f = flyingNow(); const took = !!f && f.key(code, down); if (took) pokes++; return took; },
    /** every key let go (the player's page lost the focus) */
    freeRelease: () => flight?.release(),
    /** stand the camera anywhere, to look at something closely: a preset of this name for `camera` to hold */
    view: (name: string, pos: [number, number, number], look: [number, number, number], fov = 48) => { CAMERA_PRESETS[name] = { pos, look, fov }; transport.manualCamera = name; return name; },
    /** how many frames have been drawn (two readings a while apart give the show's own frame rate) */
    frames: () => framesDrawn,
    /** the shadow maps' slots now (each one's lamp, strength and filter step) and the maps drawn last frame; `on`
     *  false: no lamp casts (the surfaces' shaders unchanged: `?shadows=0` is the page without them) */
    shadows: (on?: boolean) => { if (!shadows) return null; if (on !== undefined) shadows.enabled = on; const ms = { choose: +shadowMs.choose.toFixed(3), draw: +shadowMs.draw.toFixed(3), worst: +shadowMs.worst.toFixed(2), frames: shadowMs.frames }; shadowMs.worst = 0; shadowMs.frames = 0; return { on: shadows.enabled, drawn: shadows.drawn, slots: shadows.state(), ms, ...shadows.top() }; },
    /** save the shadow maps' strip as rig/spike/<name>.png: each casting lamp's view of what casts, white on black,
     *  slot by slot from the left (to check a map by eye) */
    shadowStrip: async (name: string) => {
      if (!shadows) return null;
      const T = shadows.target, px = await (renderer as unknown as { readRenderTargetPixelsAsync(t: unknown, x: number, y: number, w: number, h: number): Promise<Uint8Array> }).readRenderTargetPixelsAsync(T, 0, 0, T.width, T.height);
      const c = document.createElement("canvas"); c.width = T.width; c.height = T.height;
      const g = c.getContext("2d")!, img = g.createImageData(T.width, T.height);
      for (let i = 0; i < T.width * T.height; i++) { img.data[i * 4] = px[i * 4]; img.data[i * 4 + 1] = px[i * 4 + 1]; img.data[i * 4 + 2] = px[i * 4 + 2]; img.data[i * 4 + 3] = 255; }
      g.putImageData(img, 0, 0);
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
      return blob ? (await fetch(`/spike/shot?name=${encodeURIComponent(name)}`, { method: "POST", body: blob })).json() : null;
    },
    /** a cone light's rows as the shaders read them: its lens and the tangent of its half angle, its aim and edge, its
     *  radiance and its shadow slot (0 none) */
    lamp: (i: number) => [0, 1, 2].map((k) => lights.data[i * 3 + k].toArray().map((v) => +v.toFixed(3))),
    // the room's own light: each cell's place and strength, the lamps that reach the hall, the hall as laid out
    roomGain: (g?: number) => { if (g !== undefined) ROOM_LIGHT.gain = g; return ROOM_LIGHT.gain; },
    roomLight: () => (roomLight ? { on: roomLight.enabled, reached: roomLight.reached, listed: [0, 1, 2, 3].map((z) => roomLight.listed(z).length), lit: lights.lit, cells: Array.from({ length: roomLight.count }, (_, c) => [...roomLight.data[c * 2].toArray().slice(0, 3), ...roomLight.data[c * 2 + 1].toArray().slice(0, 3)].map((v) => +v.toFixed(3))), hall: rig.hall ? { triangles: rig.hall.triangles, lines: rig.hall.plan.lines, girders: rig.hall.plan.girders.length, feet: rig.hall.plan.feet.length, chains: rig.hall.plan.chains.length, wires: rig.hall.plan.wires.length } : null } : null),
    /** the band's light held: its knee and its most (the show's units; src/shine.ts HOLD), `on` false for none */
    hold: (h: { on?: boolean; knee?: number; most?: number } = {}) => { if (h.on !== undefined || h.knee !== undefined || h.most !== undefined) setHold(shineRoom, h.on ?? true, h.knee ?? shineRoom.hold.value.x, h.most ?? shineRoom.hold.value.y); return { knee: shineRoom.hold.value.x, most: shineRoom.hold.value.y }; },
    /** where the band's players stand now (their chests) */
    where: () => Object.fromEntries([...bandWhere].map(([k, v]) => [k, v.map((x) => +x.toFixed(2))])),
    /** the loop range by bar index (the whole window by default) */
    loop: (from: number, to: number) => { setLoopRange(from, to); return { ...loopRange }; }, get loopRange() { return { ...loopRange }; }, track,
    /** switch the post-decision features on or off: { laserFog, structure, cull, stress } (the bench measures each one's cost) */
    features: (f: Partial<Features>) => { setFeatures(f); structureScale = features.structure ? 1 : 0; $<HTMLInputElement>("structure").value = String(structureScale); $("structure-v").textContent = `x${structureScale.toFixed(2)}`; return { ...features }; },
    /** the laser landings' look (decision 12): `dot` the hot spot and its halo, `sparkle` its flicker, `stripe` the beam's
     *  light on the heads it grazes, `pool` the light around the landing (each a gain; 1 = as built, sparkle 0.3) */
    hitLook: (l: { dot?: number; sparkle?: number; stripe?: number; pool?: number }) => { if (crowdHits) { if (l.dot !== undefined) crowdHits.u.dot.value = l.dot; if (l.sparkle !== undefined) crowdHits.u.sparkle.value = l.sparkle; } if (l.stripe !== undefined) rig.hitU.stripe.value = l.stripe; if (l.pool !== undefined) rig.hitU.pool.value = l.pool; return { dot: crowdHits?.u.dot.value, sparkle: crowdHits?.u.sparkle.value, stripe: rig.hitU.stripe.value, pool: rig.hitU.pool.value }; },
    /** the crowd's motion gains (`bob` the kick's dip and the drops' lift, `sway` the idle sway; 1 = as built, 0 = still)
     *  and `near` (m: a figure whose head is that close to the camera is not drawn); returns this frame's motion */
    crowdMotion: (g: { bob?: number; sway?: number; near?: number } = {}) => { if (g.bob !== undefined) CROWD.motion.bob = g.bob; if (g.sway !== undefined) CROWD.motion.sway = g.sway; if (g.near !== undefined) rig.crowdU.near.value = g.near; return { ...CROWD.motion, near: rig.crowdU.near.value, figures: CROWD.figures?.figures.length ?? 0, lod: [...rig.lodCounts], arms: [...rig.armCounts], raisers: CROWD.figures?.raisers ?? 0, style: CROWD.on ? CROWD.style : null }; },
    /** this frame's laser landings on the crowd: point, beam direction, colour x intensity */
    landings: () => hitBuf ? Array.from({ length: hitBuf.count }, (_, i) => ({ p: hitBuf.data[i * 3].toArray().slice(0, 3), d: hitBuf.data[i * 3 + 1].toArray().slice(0, 3), c: hitBuf.data[i * 3 + 2].toArray().slice(0, 3) })) : [],
    /** gain on the emitter cores (0 = the haze glow alone, for calibrating) */
    laserCoreGain: (v: number) => { lasers.u.gain.value = v; },
    /** set a panel slider by id (haze, structure, nscale, bloom, exposure, power, laserpower, phaseg) */
    slider: (name: string, v: number) => { const s = sliders[name]; if (!s) return; s.el.value = String(v); s.el.dispatchEvent(new Event("input")); },
    /** the render-quality options: { tone: "aces" | "agx" | "neutral", dither, bloom: "stock" | "soft", lineAA, softHaze, hazeSmooth } */
    render: (o: Partial<RenderOptions> = {}) => setRender(o),
    /** the defaults (all five on since 2026-11-09) and the signed-off look (`?post=off`) */
    renderDefaults: { ...RENDER_DEFAULTS }, renderOff: { ...RENDER_OFF },
    /** tuning: the bloom's threshold, knee and radius directly, and the haze lookup's lateral dither (0..1) */
    bloomParams: (p: { threshold?: number; knee?: number; radius?: number }) => { const b = bloomNode as unknown as { threshold: { value: number }; radius: { value: number }; smoothWidth: { value: number } } | null; if (!b) return null; if (p.threshold !== undefined) b.threshold.value = p.threshold; if (p.knee !== undefined) b.smoothWidth.value = p.knee; if (p.radius !== undefined) b.radius.value = p.radius; return { threshold: b.threshold.value, knee: b.smoothWidth.value, radius: b.radius.value }; },
    ditherXY: (v: number) => { if (fog) fog.u.ditherXY.value = v; },
    /** the haze grid's depth range (m): `near` 2 and `far` 56 as built; a diagnostic for the slices near the lens */
    fogRange: (r: { near?: number; far?: number }) => { if (fog) { if (r.near !== undefined) fog.u.near.value = r.near; if (r.far !== undefined) fog.u.far.value = r.far; } return fog ? { near: fog.u.near.value, far: fog.u.far.value } : null; },
    /** the fog object (uniform values, tile counts) for debugging */
    get fog() { return fog; },
    /** the wall's last frame at the LED resolution, written to spike/<name>.png (for judging a wall programme up close) */
    wallShot: async (name: string) => { const b = await rig.wall?.snapshot(); if (!b) return null; return fetch(`/spike/shot?name=${encodeURIComponent(name)}`, { method: "POST", body: b }).then((r) => r.json()); },
    hideUI: toggleUI, get mode() { return mode; }, warnings: show.warnings, stats, presets: Object.keys(CAMERA_PRESETS), scene: sceneName, sheet: sheetName,
    // diagnostics: which fog lights reach a point (CPU mirror of coneTerms), by screen ray or world point
    probe: (x: number, y: number, z: number, cell = 0.15) => {
      const out: Record<string, unknown>[] = [];
      for (let i = 0; i < lights.count; i++) {
        const L0 = lights.data[i * 3], L1 = lights.data[i * 3 + 1], L2 = lights.data[i * 3 + 2];
        const lx = x - L0.x, ly = y - L0.y, lz = z - L0.z;
        const d2 = lx * lx + ly * ly + lz * lz;
        const along = Math.max(lx * L1.x + ly * L1.y + lz * L1.z, 1e-3);
        const perp = Math.sqrt(Math.max(d2 - along * along, 0));
        const R = along * L0.w, R2 = R * R, Reff2 = R2 + cell * cell, Reff = Math.sqrt(Reff2);
        const e = (Reff - perp) / (Reff - Reff * L1.w);
        const ss = e <= 0 ? 0 : e >= 1 ? 1 : e * e * (3 - 2 * e);
        const cone = ss * (R2 / Reff2) * Math.min(1, Math.max(0, along / 0.3));
        if (cone > 1e-3) out.push({ head: FOG_HEADS[i].id, lane: FOG_HEADS[i].pair.lane, side: FOG_HEADS[i].side, cone: +cone.toFixed(3), d: +Math.sqrt(d2).toFixed(2), along: +along.toFixed(2), perp: +perp.toFixed(2), R: +R.toFixed(2), radiance: +(L2.x + L2.y + L2.z).toFixed(2) });
      }
      return out;
    },
    probeRay: (ndcX: number, ndcY: number, depths: number[]) => {
      const m = camera.matrixWorld.elements;
      const th = Math.tan((camera.fov * 0.5 * Math.PI) / 180);
      return depths.map((d) => {
        const vx = ndcX * th * camera.aspect, vy = ndcY * th;
        const px = camera.position.x + (m[0] * vx + m[4] * vy - m[8]) * d;
        const py = camera.position.y + (m[1] * vx + m[5] * vy - m[9]) * d;
        const pz = camera.position.z + (m[2] * vx + m[6] * vy - m[10]) * d;
        return { depth: d, p: [+px.toFixed(2), +py.toFixed(2), +pz.toFixed(2)], hits: (window as unknown as { __rig: { probe: (x: number, y: number, z: number) => unknown } }).__rig.probe(px, py, pz) };
      });
    },
    /** the lit laser beams as the haze sees them (origin, dir, length, radius, irradiance) */
    laserBeams: () => Array.from({ length: laserBuf.count }, (_, i) => ({ o: laserBuf.data[i * 3].toArray().slice(0, 3), r: laserBuf.data[i * 3].w, d: laserBuf.data[i * 3 + 1].toArray().slice(0, 3), len: laserBuf.data[i * 3 + 1].w, e: laserBuf.data[i * 3 + 2].toArray().slice(0, 3) })),
    cameraPos: () => camera.position.toArray(),
    /** each rebuilt piece's small detail as drawn in the last frame (decided where the shot started: prop-geo.ts
     *  fineFrom): the set's pieces in its order, then the players' guitars and the kit */
    fineDrawn: () => fines.map((k) => k.fine.visible),
    /** the DJ booth's screen now: its look, whether the room feed shows, whether the big wall handed it a frame */
    booth: () => (boothScreen ? { look: boothScreen.look, feed: boothScreen.feed, wall: !!rig.wall?.active } : null),
    /** the booth's canvas and the wall's this frame (for judging the booth's looks) */
    boothFrames: () => ({ booth: boothScreen?.frame ?? null, wall: rig.wall?.frame ?? null }),
    get frameMs() { return stats.frameMs(); }, get gpuMs() { return stats.gpuMs(); }, get time() { return transport.t; },
  };

  window.addEventListener("keydown", (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    // flying, the movement keys are the free camera's (src/free-camera.ts), here and not the player's
    if (transport.manualCamera === "free" && flight && !e.ctrlKey && !e.altKey && !e.metaKey && flight.key(e.code, true)) { e.preventDefault(); return; }
    // under the player the keys are the player's (space, the arrows, next and previous); what it does not take is the rig's
    if (host) { if (host.key({ code: e.code, key: e.key, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey, repeat: e.repeat })) { e.preventDefault(); return; } if (e.code === "Space" || e.key === "r" || e.key === "R" || e.key === "h" || e.key === "H") return; }
    if (e.code === "Space") { e.preventDefault(); togglePlay(); }
    else if (e.key === "r" || e.key === "R") setTime(loopRange.start);
    else if (e.key === "s" || e.key === "S") requestShot();
    else if (e.key === "b" || e.key === "B") stats.startBench(5000);
    else if (e.key === "h" || e.key === "H") toggleUI();
    else if (e.key === "f" || e.key === "F") setMode(mode === "froxel" ? "cones" : mode === "cones" ? "none" : "froxel");
    else if (e.key === "l" || e.key === "L") setFeatures({ laserFog: !features.laserFog });
    else if (e.key === "1") transport.manualCamera = "wide";
    else if (e.key === "2") transport.manualCamera = "mid";
    else if (e.key === "3") transport.manualCamera = "low";
    else if (e.key === "4") transport.manualCamera = "crowd";
    else if (e.key === "0") transport.manualCamera = null;
  });

  // --- frame ---------------------------------------------------------------------------------------------
  const state: PairState = blankState();
  const fogHeadIndex = new Map<number, number>(); FOG_HEADS.forEach((h, i) => fogHeadIndex.set(h.id, i));
  const laserHeadIndex = new Map<number, number>(); LASER_HEADS.forEach((h, i) => laserHeadIndex.set(h.id, i));
  const overlay = $("overlay");
  const timeEl = $("time"), barBeatEl = $("barbeat");
  let last = performance.now();
  // the frames drawn, and the last of them; `?fps=33` holds a rate on this page by itself (in the player, its host does;
  // under `?export=1` it is the export's frame rate instead)
  let lastDrawn = -Infinity, framesDrawn = 0, touchSeen = -1;
  const fpsCap = exportMode ? 0 : Math.max(0, Number(params.get("fps")) || 0);
  // while an export runs it draws every frame itself, on its own clock (exportShow)
  let exporting = false;
  const rest = new Rest();
  let frameNo = 0;
  const look3 = new Vector3();
  let structureNow = 0;

  const fwd3 = new Vector3(), right3 = new Vector3(), up3 = new Vector3(), worldUp3 = new Vector3(0, 1, 0);
  function update(t: number, dt: number, camT = t) {
    // the band, posed at the song's time (and its bodies where the lasers stop)
    bandRig?.update(t);
    if (bandRig && BAND.solids) BAND.solids.setBodies(bandRig.bodies());
    // camera (`camT`: the outgoing shot of a dissolve is the camera just before its cut, the fixtures at t)
    const pos = show.camera.pos.valueAt(camT), lk = show.camera.look.valueAt(camT);
    const preset = transport.manualCamera ? CAMERA_PRESETS[transport.manualCamera] : null;
    if (preset) { camera.position.set(...preset.pos); look3.set(...preset.look); camera.fov = preset.fov ?? 48; }
    else { camera.position.set(pos[0], pos[1], pos[2]); look3.set(lk[0], lk[1], lk[2]); camera.fov = show.camera.fov.valueAt(camT); }
    // each piece's small detail: by the camera the shot started on (a cut's landing, a millisecond in), through its moves
    // (a flying camera is no shot: every piece near enough to see keeps its detail, nothing pops as it moves)
    if (fines.length) { const from = preset ? preset.pos : shotCamera(show.camera, camT, show.window.start); const flyingNow = transport.manualCamera === "free"; for (const k of fines) k.fine.visible = flyingNow || fineFrom(from, k.at, k.reach); }
    // the roll: the camera's up turned about its view axis (level at 0, which is every sheet that names none)
    const rollDeg = preset ? 0 : show.camera.roll.valueAt(camT);
    if (rollDeg) {
      fwd3.copy(look3).sub(camera.position).normalize();
      right3.crossVectors(fwd3, worldUp3).normalize();
      up3.crossVectors(right3, fwd3);
      const a = (rollDeg * Math.PI) / 180;
      camera.up.copy(up3).multiplyScalar(Math.cos(a)).addScaledVector(right3, Math.sin(a));
    } else camera.up.set(0, 1, 0);
    camera.lookAt(look3);
    // the operator's hands (the filmed look's drift): the show's own shots only, a long lens's the most
    if (film && !preset) { const [yaw, pitch, roll] = driftAt(camT, filmSeed, film.drift * driftShare(camera.fov)); camera.rotateY(yaw); camera.rotateX(pitch); camera.rotateZ(roll); }
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    // the crowd's motion now: the shader moves the figures by it and the beams stop on them where they are drawn
    if (crowdMusic) { crowdMusic.motionAt(t, CROWD.motion); rig.setCrowdMotion(CROWD.motion); }
    rig.setStaff(t, CROWD.motion);
    // fixtures
    const sigma = show.haze.valueAt(t) * hazeScale;
    // the grade (a sheet's `grade` cues): each a share of the look's value, under the slider
    laserBuf.power = gradeSet.laser * graded(show.grade.laser, gradeBase.laser, t);
    if (bloomNode) (bloomNode.strength as { value: number }).value = gradeSet.bloom * graded(show.grade.bloom, gradeBase.bloom, t);
    renderer.toneMappingExposure = gradeSet.exposure * graded(show.grade.exposure, gradeBase.exposure, t);
    lasers.begin();
    // (a song starts dark: every light and laser held until its first sound, cues.ts OPENING; the wall is not)
    const open = openingLevel(opening, openFade, t);
    // the room's light for the band's spots: the summed levels of the show's own pairs, the flashes (strobes, blinders) aside
    let room = 0;
    for (const pair of PAIRS) {
      if (pair.lane === BAND_SPOT.cluster) continue;
      const ch = show.pairs.get(pair.id)!;
      evalPair(show, ch, t, state);
      if (pair.cls !== "strobe" && pair.cls !== "blinder") room += state.intensity;
      pair.heads.forEach((hid, k) => {
        // a member-order chase tells the two members of a pair apart in brightness (state.side); their aim is one
        const intensity = transport.started ? state.intensity * state.side[k] * open : 0;
        // (and a front crossing the stage tells them apart in aim while it passes: state.sidePan / sideTilt)
        const pan = state.sidePan[k], tilt = state.sideTilt[k];
        rig.setHead(hid, pan, tilt, intensity, state.colour);
        const fi = fogHeadIndex.get(hid);
        if (fi !== undefined) {
          lights.set(fi, pan, tilt, state.zoom, intensity, state.colour);
          if (mode === "cones") {
            const cls = BEAM[pair.cls];
            const half = (Math.max(cls.minAngle, Math.min(cls.maxAngle, state.zoom)) * 0.5 * Math.PI) / 180;
            const solid = 2 * Math.PI * (1 - Math.cos(half));
            cones.set(fi, pan, tilt, state.zoom, intensity, state.colour, (lights.power * cls.power) / solid);
          }
        }
        const li = laserHeadIndex.get(hid);
        if (li !== undefined) lasers.set(li, pan, tilt, state.zoom, intensity, state.colour, state.beams, state.width, state.palette, state.laser, k);
      });
    }
    // the band's follow spots, after the room is known
    const spot = (head: (typeof HEADS)[number], pan: number, tilt: number, level: number, colour: [number, number, number] = BAND_SPOT.colour) => {
      const intensity = transport.started ? level * open : 0;
      rig.setHead(head.id, pan, tilt, intensity, colour);
      const fi = fogHeadIndex.get(head.id);
      if (fi === undefined) return;
      lights.set(fi, pan, tilt, BAND_SPOT.zoom, intensity, colour);
      if (mode === "cones") { const cls = BEAM.spot, half = (Math.max(cls.minAngle, Math.min(cls.maxAngle, BAND_SPOT.zoom)) * 0.5 * Math.PI) / 180; cones.set(fi, pan, tilt, BAND_SPOT.zoom, intensity, colour, (lights.power * cls.power) / (2 * Math.PI * (1 - Math.cos(half)))); }
    };
    const where = bandRig ? bandRig.where(bandWhere as never) : null;
    if (bandSpots) bandSpots.at(t, where, room, spot);
    else for (const h of bandSpotHeads) spot(h, 0, 40, 0);
    rig.commit();
    lasers.commit();
    if (crowdHits) { crowdHits.update(); crowdHits.u.sigma.value = sigma; crowdHits.u.time.value = t; }
    if (mode === "cones") { cones.commit(); cones.u.sigma.value = sigma; cones.u.g.value = phaseG; cones.u.time.value = t; }
    lasers.u.sigma.value = sigma;
    lasers.u.pxAngle.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / H;   // one pixel's angle, for the cores' line AA
    // the wall: its channels, the programme drawn into the LED texture, and its light into the haze
    const wallIntensity = transport.started ? show.wall.intensity.valueAt(t) : 0;
    rig.u.wallIntensity.value = wallIntensity;
    const wc = show.wall.colour.valueAt(t); rig.u.wallColour.value.setRGB(wc[0], wc[1], wc[2]);
    rig.u.wallPattern.value = show.wall.pattern.valueAt(t);
    rig.u.time.value = t;
    let wallMean: [number, number, number] = [0, 0, 0];
    if (rig.wall) {
      const loc = show.grid.locate(t);
      const beatNow = show.grid.beatOf(t);
      const beatSeconds = show.grid.timeOfBeat(Math.floor(beatNow) + 1) - show.grid.timeOfBeat(Math.floor(beatNow));
      const drawn = rig.wall.render(show.wall.programme.valueAt(t), wc, { t, beat: beatNow, beatFrac: loc.beatFrac, subdivisionPhase: (s) => pulsePhase(show.grid, t, s), intensity: wallIntensity, beatSeconds, bar: loc.bar?.i, barFrac: loc.bar ? (loc.beat - 1 + loc.beatFrac) / loc.bar.n_beats : 0, timeOfBar: (i) => (show.grid.has(i) ? show.grid.bar(i).start : t) }, wallSources);
      rig.u.wallUseTex.value = drawn ? 1 : 0;
      if (drawn) wallMean = [rig.wall.mean[0] * wallIntensity, rig.wall.mean[1] * wallIntensity, rig.wall.mean[2] * wallIntensity];
      else { const pat = show.wall.pattern.valueAt(t); const m = wallIntensity * (0.15 + 0.85 * (0.5 - 0.25 * Math.min(1, Math.max(0, pat)))); wallMean = [wc[0] * m, wc[1] * m, wc[2] * m]; }
    }
    lights.setWall(screenMeter && (rig.screenU.wall.value as number) > 0 ? wallWithFeed(wallMean, screenMeter.mean, rig.screenU.wall.value as number, wallWin) : wallMean, transport.started ? show.wall.light.valueAt(t) : 0);
    // the DJ booth's screen and gear, after the wall (the screen folds and echoes the wall's frame)
    if (boothScreen) {
      const b = show.grid.beatOf(t), bs = show.grid.timeOfBeat(Math.floor(b) + 1) - show.grid.timeOfBeat(Math.floor(b));
      const r = boothScreen.draw({ t, started: transport.started, colour: [wc[0], wc[1], wc[2]], intensity: wallIntensity, beat: b, beatSeconds: bs, wall: { frame: rig.wall?.active ? rig.wall.frame : null, lanes: wallLanesOf(show.wall.programme.valueAt(t)?.params) } });
      boothU.level.value = r.level; boothU.feed.value = boothScreen.feed;
    }
    boothDecks?.update(t, [wc[0], wc[1], wc[2]], transport.started);
    boothStrip?.update(t, [wc[0], wc[1], wc[2]], transport.started);
    lights.commit();
    if (roomBuilt || fines.length || (people && bandRig)) roomGlow(lights, shineRoom);
    roomLight?.meter(lights, laserBuf.enabled ? laserBuf : null, screenMeter ? screenGlows(screenPlaces, screenMeter.mean, rig.screenU.level.value as number) : []);
    // (each casting lamp's map beside its light again: writing the heads cleared it)
    shadows?.mark(lights);
    structureNow = show.hazeNoise.amount.valueAt(t) * structureScale;
    if (fog && mode === "froxel") {
      fog.u.sigma.value = sigma; fog.u.g.value = phaseG; fog.setCamera(camera);
      fog.u.noiseAmount.value = structureNow;
      fog.u.noiseScale.value = noiseScaleOverride > 0 ? noiseScaleOverride : show.hazeNoise.scale.valueAt(t);
      const w = show.hazeNoise.wind.valueAt(t); fog.u.wind.value.set(w[0], w[1], w[2]);
      fog.u.time.value = t;
    }
    void dt;
  }

  function frame() {
    requestAnimationFrame(frame);
    if (exporting) return;
    const now = performance.now();
    // fewer frames than the screen offers where the host asks (the player, while it has an import running: the
    // analysis needs the card too), or `?fps=`: a frame not due is not drawn at all
    if (!frameDue(now, lastDrawn, host?.fps?.() ?? fpsCap)) return;
    // the player's clock: its audio's own time, so the show cannot drift from what is heard
    const c = host ? host.clock() : null;
    // ... and a paused show under the player is a still picture: once it has settled it is not drawn again until
    // something changes (pace.ts: Rest). The frames are still offered and looked at, so play is the very next one.
    // The debug mode rests too: its dials and keys are a touch each, and the picture settles again after every one.
    // the free camera flies on the wall's clock, paused or not; while it moves the picture is drawn
    const flying = transport.manualCamera === "free" && flight ? flight : null;
    if (flying) { flying.step(Math.min(0.1, (now - flightAt) / 1000)); CAMERA_PRESETS.free = flying.view(); }
    flightAt = now;
    const touch = pokes + (host?.touched?.() ?? 0), touched = touch !== touchSeen;
    touchSeen = touch;
    if (c && !rest.draws(c, touched || !!shotName || captures.length > 0 || stats.benching || !!flying?.moving())) { stats.idle(); return; }
    lastDrawn = now; framesDrawn++;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (c) {
      transport.playing = c.playing;
      if (c.playing || c.t > 0.05) transport.started = true;
      transport.t = Math.min(show.window.end, Math.max(show.window.start, c.t));
    } else if (transport.playing) {
      if (audio && audioBox.checked && !audio.paused) transport.t = audio.currentTime;
      else transport.t += dt;
      if (transport.loop && transport.t >= loopRange.end) setTime(loopRange.start);
      else if (transport.t >= show.window.end) { transport.t = show.window.end; togglePlay(); }
    }
    draw(dt);
  }

  /** The lamps' shadow maps for this frame's lights: which lamps cast, and their maps drawn (once a frame: a dissolve's
   *  two shots are the same lights). A still picture (the show paused) has its shadows at once, no fade. */
  function castShadows(dt: number) {
    if (!shadows) return;
    // (for the shot that stays: a dissolve's incoming camera)
    const preset = transport.manualCamera ? CAMERA_PRESETS[transport.manualCamera] : null;
    shadows.look(preset ? preset.pos : show.camera.pos.valueAt(transport.t), preset ? preset.look : show.camera.look.valueAt(transport.t), preset ? preset.fov ?? 48 : show.camera.fov.valueAt(transport.t));
    const t0 = performance.now();
    shadows.frame(lights, dt, !transport.playing);
    const t1 = performance.now();
    shadows.render(renderer as never, rig.scene, lights);
    // (what the maps cost the page's own thread, for the readout: this frame's, and the worst since it was last read)
    const t2 = performance.now();
    shadowMs.choose += (t1 - t0 - shadowMs.choose) * 0.1; shadowMs.draw += (t2 - t1 - shadowMs.draw) * 0.1; shadowMs.worst = Math.max(shadowMs.worst, t2 - t0); shadowMs.frames++;
  }
  const shadowMs = { choose: 0, draw: 0, worst: 0, frames: 0 };

  /** One frame of the show at transport.t, whatever set it (the wall clock, the player's audio, an export's clock). */
  function draw(dt: number) {
    // a dissolving cut: draw the outgoing shot (the camera just before the cut, the rig as it is now) into the spare
    // target, then the incoming shot mixes it in, fading over the cut's dissolve (two renders a frame while it runs)
    const cut = transport.manualCamera ? null : dissolveAt(show.camera.cuts, transport.t);
    dissolveAlpha.value = 0;
    // the figures' detail for the shot's camera (both while a cut dissolves): fine near the lens, the default beyond
    if (rig.crowd) {
      const preset = transport.manualCamera ? CAMERA_PRESETS[transport.manualCamera] : null;
      const at = (tt: number) => (preset ? preset.pos : show.camera.pos.valueAt(tt));
      rig.crowdLod(cut ? [at(cut.t - 1e-3), at(transport.t)] : [at(transport.t)]);
    }
    // (the outgoing shot's picture: drawn on the dissolve's first frame and kept, cues.ts outgoingDue; every frame
    // in an export or a still picture)
    const outgoing = !!cut && outgoingDue(cut, transport.t, snapOf, exporting || !transport.playing);
    if (cut && outgoing) {
      update(transport.t, dt, cut.t - 1e-3);
      castShadows(dt);
      if (fog && mode === "froxel") fog.compute(renderer);
      const target = snapRT[1 - snapCur];
      filmU.finish.value = 0;
      renderer.setRenderTarget(target); post.render(); renderer.setRenderTarget(null);
      filmU.finish.value = 1;
      snapCur = 1 - snapCur; snapNode.value = target.texture;
      snapOf = { cut: cut.t, t: transport.t };
      // the incoming shot is a frame of its own to three, so its scene, lasers and bloom are drawn from its camera
      // (before 2026-11-17 they were the outgoing shot's: no crossfade, and the cut landed when the dissolve ended)
      nodeFrame.update();
    }
    if (cut) {
      const x = Math.min(1, Math.max(0, (transport.t - cut.t) / cut.dissolve));
      dissolveAlpha.value = 1 - x * x * (3 - 2 * x);
    } else snapOf = null;
    const t0 = performance.now();
    filmU.frame.value = grainFrame(transport.t);
    update(transport.t, dt);
    const t1 = performance.now();
    if (!outgoing) castShadows(dt);
    if (fog && mode === "froxel") fog.compute(renderer);
    // the big screens' feed: its camera on the take's shot, pushing in through it, in an operator's hands; drawn every
    // other frame into the target the screens are not showing, then shown; the wall's share of it
    if (screenFeed) {
      const take = takeAt(screenTakes, transport.t), at = take ? CAMERA_PRESETS[take.shot] : null;
      if (take && at) {
        const c = screenFeed.camera, k = Math.min(1, Math.max(0, (transport.t - take.t0) / Math.max(1e-3, take.t1 - take.t0)));
        c.position.set(at.pos[0], at.pos[1], at.pos[2]); c.up.set(0, 1, 0); c.lookAt(at.look[0], at.look[1], at.look[2]);
        c.fov = (at.fov ?? 40) * (1 - FEED_CAMERA.push * k);
        const [yaw, pitch, roll] = driftAt(transport.t, filmSeed + 101, FEED_CAMERA.drift * driftShare(c.fov)); c.rotateY(yaw); c.rotateX(pitch); c.rotateZ(roll);
        c.updateProjectionMatrix(); c.updateMatrixWorld();
        if (screenFeed.render(renderer, [rig.scene, fx], [rig.crowd, rig.staff?.group])) { rig.screenU.setFeed(screenFeed.shown); if (screenMeter && screenFeed.drawn % 3 === 0) screenMeter.measure(renderer); }
      }
      rig.screenU.wall.value = wallLevel(screenSpans, transport.t);
    }
    if (feed && boothScreen?.look === "room") { for (const o of feedScreens) o.visible = false; feed.render(renderer, feedMode >= 2 ? [rig.scene, fx] : [rig.scene]); for (const o of feedScreens) o.visible = true; }
    post.render();
    stats.js(t1 - t0, performance.now() - t1);
    if (shotName) {
      const name = shotName; shotName = null;
      canvas.toBlob((blob) => {
        if (!blob) return;
        fetch(`/spike/shot?name=${encodeURIComponent(name)}`, { method: "POST", body: blob }).then((r) => r.json()).then((j) => console.log("[shot]", j)).catch((e) => console.warn("[shot]", e));
      }, "image/png");
    }
    // (a note's picture: the frame just drawn, made small, read before the canvas is handed to the screen)
    while (captures.length) {
      const { width, done } = captures.shift()!;
      try {
        const small = document.createElement("canvas");
        small.width = width; small.height = Math.max(1, Math.round((width * canvas.height) / Math.max(1, canvas.width)));
        small.getContext("2d")!.drawImage(canvas, 0, 0, small.width, small.height);
        done(small.toDataURL("image/jpeg", 0.82));
      } catch (e) { console.warn("[capture]", e); done(null); }
    }
    if (stats.gpuAvailable) {
      renderer.resolveTimestampsAsync(TimestampQuery.RENDER);
      renderer.resolveTimestampsAsync(TimestampQuery.COMPUTE);
    }
    stats.frame(renderer.info.render.timestamp, mode === "froxel" ? renderer.info.compute.timestamp : 0);
    if ((frameNo++ & 7) === 0) {
      syncDebug();
      const { bar, beat, beatFrac } = show.grid.locate(transport.t);
      timeEl.textContent = transport.t.toFixed(3);
      // the section playing, by its label (a library sheet names the treatment) or its look
      const sec = bar ? sectionList.find((s) => bar.i >= s.bar && bar.i < s.bar + s.bars) : undefined;
      // (bar 0 is the map's first beat; the bars before it are the lead-in to the top of the track: One's war intro)
      barBeatEl.textContent = (bar ? `${bar.i < 0 ? "lead-in " : ""}bar ${bar.i} beat ${beat}.${Math.floor(beatFrac * 4) + 1}` : "bar - beat -") + (sec ? ` - ${sec.label ?? sec.look}` : "");
      seek.valueAsNumber = (transport.t - show.window.start) / (show.window.end - show.window.start);
      const fogLine = mode === "froxel" && fog
        ? `froxels ${fog.dims.nx}x${fog.dims.ny}x${fog.dims.nz} = ${(fog.froxelCount / 1e6).toFixed(2)} M, ${lights.lit} cones${lights.wallLit ? ` (${lights.wallLit} of them the wall's light)` : ""}${lights.lit > lights.count + lights.wallLit ? ` (${lights.count} + ${lights.lit - lights.count - lights.wallLit} stress copies)` : ""} + ${laserBuf.enabled ? laserBuf.count : 0} laser beams (${fog.tiles.nx}x${fog.tiles.ny} cull tiles, cone cull ${fog.cullCones ? "on" : "off"}${fog.cullLasers ? "" : ", laser cull OFF"})${rig.wall ? `, wall ${rig.wallPixels[0]}x${rig.wallPixels[1]}${rig.wall.active ? ` ${show.wall.programme.valueAt(transport.t)?.name}` : ""}` : ""}`
        : mode === "cones" ? `cone meshes: ${FOG_HEADS.length}` : "no volumetrics";
      // the dials as the show has them now (a sheet's haze and grade cues), under the sliders
      const dialLine = `air ${(show.haze.valueAt(transport.t) * hazeScale).toFixed(4)}/m, structure ${structureNow.toFixed(2)} - lasers x${graded(show.grade.laser, gradeBase.laser, transport.t).toFixed(2)} - bloom ${(gradeSet.bloom * graded(show.grade.bloom, gradeBase.bloom, transport.t)).toFixed(2)} - exposure ${(gradeSet.exposure * graded(show.grade.exposure, gradeBase.exposure, transport.t)).toFixed(3)}`;
      overlay.textContent = `${W}x${H} - scene ${RIG.name} - ${sheetLabel} on ${gridLabel} - mode ${mode} - ${fogLine}\n${dialLine}\n${stats.text()}\nheads ${HEADS.length} (${SPOT_HEADS.length} spots, ${BEAM_HEADS.length} beams, ${WASH_HEADS.length} washes${STROBE_HEADS.length ? `, ${STROBE_HEADS.length} strobes` : ""}${BLINDER_HEADS.length ? `, ${BLINDER_HEADS.length} blinders` : ""}, ${LASER_HEADS.length} lasers, ${lasers.litBeams} laser beams lit${hitBuf ? `, ${hitBuf.count} landing on the crowd` : ""}) - haze ${(show.haze.valueAt(transport.t) * hazeScale).toFixed(3)}/m, structure ${structureNow.toFixed(2)}${CROWD.on ? (CROWD.figures ? `, crowd of ${CROWD.figures.figures.length} figures${CROWD.motion.energy > 0.01 ? ` (energy ${CROWD.motion.energy.toFixed(2)}${CROWD.motion.handsTo > 0 ? `, hands ${CROWD.motion.handsTo.toFixed(2)}` : ""}${CROWD.motion.clapTo > 0 ? ", clapping" : ""}${CROWD.motion.phonesTo > 0 ? `, ${CROWD.motion.lighter ? "lighters" : "phones"} ${CROWD.motion.phonesTo.toFixed(2)}` : ""})` : ""}` : ", crowd (lumps)") : ""}${show.warnings.length ? `\ncue sheet warnings: ${show.warnings.length} (see console)` : ""}`;
    }
  }
  frame();
  step("drawn");

  // the export (src/export.ts; scripts/export.mjs drives it): what the page waits on before its first frame (the album
  // art, the decoded mix's waveform, the fonts: each would change the opening frames if it arrived during the export),
  // then every frame of the show on the export's clock, encoded in the page and sent to the script as it comes
  const exportReady = Promise.allSettled([coverLoaded, waveformLoaded, document.fonts?.ready]).then(() => undefined);
  async function exportShow(o: ExportOptions & { fps?: number; from?: number; to?: number } = {}) {
    if (exporting) throw new Error("an export is running already");
    const sink = (window as unknown as { __exportChunks?: ExportSink["chunks"]; __exportProgress?: ExportSink["progress"] });
    if (typeof sink.__exportChunks !== "function") throw new Error("no sink for the stream: the export runs from scripts/export.mjs");
    await exportReady;
    const clock = exportClock(show.window, o.fps ?? (Number(params.get("fps")) || 60), { from: o.from, to: o.to });
    exporting = true;
    transport.manualCamera = null;
    // (each frame counts one of three's frames, as the browser's tick does at play speed: the export's frames come
    // faster than the ticks, and a pass drawn for an earlier frame would otherwise be shown again; see nodeFrame)
    try {
      return await encodeShow(canvas, clock, (t, dt) => {
        // the show plays: lit from its first frame, each frame at exactly its time on the export's clock
        transport.t = t; transport.started = true; transport.playing = true;
        nodeFrame.update();
        framesDrawn++;
        draw(dt);
      }, { chunks: sink.__exportChunks, progress: sink.__exportProgress }, o);
    } finally {
      exporting = false; transport.playing = false;
    }
  }
  Object.assign((window as unknown as { __rig: object }).__rig, {
    /** where the show is: the time, the bar (the sheet's, from 0) and beat, the seed, the planner, the shot on screen */
    moment: momentAt,
    /** a small JPEG (a data URL) of the next frame drawn, `width` wide; null where the canvas would not give one */
    capture,
    /** resolves once what the opening frames read has arrived; with the export's frame count at a frame rate */
    exportReady: async (fps = Number(params.get("fps")) || 60) => { await exportReady; const c = exportClock(show.window, fps); return { start: c.start, end: c.end, frames: c.frames, fps, width: W, height: H }; },
    exportShow,
  });
  // under the player the music waits for this: the show is up once the first frame's work has left the GPU's queue (its
  // pipelines built, its textures in), so the opening bars are not drawn over a hitch; a queue that never says so does
  // not keep the music
  if (host) {
    const queue = (renderer as unknown as { backend: { device?: { queue?: { onSubmittedWorkDone?: () => Promise<undefined> } } } }).backend.device?.queue;
    await Promise.race([Promise.resolve(queue?.onSubmittedWorkDone?.()).catch(() => undefined), new Promise((r) => setTimeout(r, 3000))]);
  }
  step("up");
  host?.ready({ track, start: show.window.start, end: show.window.end, seed: (sheet as { generated?: { seed?: number } }).generated?.seed ?? null, label: sheetLabel });
}

main().catch((e) => fatal(`the rig failed to start:\n${e?.name === "BindError" || e?.name === "SceneError" ? e.message : e?.stack ?? e}`));
