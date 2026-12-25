// The night drive page (drive.html, a spike, 2026-12-16): a song's route (route.ts) through its city (city.ts), the car
// (car.ts) and the camera's shots, played against the song's audio. `?track=<slug>` (Sk8er Boi by default), `&seed=<n>`
// (the track's own seed by default, as the generated shows'), `&t=<s>` to start there, `&cam=<shot>` to hold one shot,
// `&res=1440` to draw at 2560 x 1440 (or `&res=1920x1080`), `&export=1` for scripts/export.mjs (exportShow, below), `&game=1` to play it (game-page.ts), `&mute=1`, `&ui=0`, `&car=wedge` for the 80s hero car (models.ts's HEROES; the sleek by default), `&look=now|rain|lines` for the other looks the owner compared (city.ts's Look; synthwave, the one chosen, by default). H hides the page's chrome, space plays, S writes a capture to
// rig/spike. `window.__drive` has seek, play, shot and state for the checks.
import { type Mesh, type Object3D, PerspectiveCamera, Scene, Vector2, Vector3, Vector4, Color, FogExp2, AgXToneMapping, NeutralToneMapping, ACESFilmicToneMapping } from "three";
import * as WEBGPU from "three/webgpu";
import { WebGPURenderer, PostProcessing } from "three/webgpu";
import { materialColor, pass, uniform, vec3, float, mix, smoothstep, exp, max, min, abs, step, fract, floor, hash, sin, fwidth, positionWorldDirection, screenUV, length, interleavedGradientNoise, screenCoordinate, vec2, Fn, luminance, renderOutput, clamp, vec4 } from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { driveSong } from "./song.ts";
import { sAt, vAt, frameAt, sectionAt, shotAt, isDropShot, dropCameraAt, DROP_FROM, DROP_TO, DROP_PULL, beatAt, upper, CAR_LANE, LOW_AHEAD, FLYBY_LEAD, AERIAL_BACK, AERIAL_UP, OPEN_LAT, OPEN_LAT_CITY, OPEN_UP, OPEN_PASS, CLOSE_RISE, CLOSE_BACK, closeSlow, FADE_IN, FADE_OUT, type Route, type Shot, type District, type VistaCam } from "./route.ts";
import { placeVistas, vistaCrossings, findVista } from "./vista.ts";
import { buildCity, cityUniforms, type Look } from "./city.ts";
import { buildCar, WALLS, lampShape } from "./car.ts";
import { loadCars, HEROES, type Hero } from "./models.ts";
import { mountains as buildMountains, Streaks } from "./neon.ts";
import { Blast } from "./blast.ts";
import { StreetCars } from "./life.ts";
import { People } from "./people.ts";
import { Movers } from "./movers.ts";
import { SkyLife } from "./skylife.ts";
import { Steam, planSteam } from "./steam.ts";
import { planPeople } from "./people-plan.ts";
import { cleanTitle } from "../wall-text.ts";
import { loadCover } from "../wall-cover.ts";
import { planMusic, bassTint, at as curveAt, breathAt, leadSlots, musicTime, powerAt, signalTime, swellAt, leadTint, writeTape, LEAD_SLOTS } from "./music.ts";
import { CYCLE_T } from "./life-plan.ts";
import { writeBars, EQ_BANDS, type Spectrum } from "./spectrum.ts";
import { breather, framesOrTimer, frameDue, paceOf, Rest } from "../pace.ts";
import { hostOf, type GameHandle, type Moment, type RigHost } from "../show-view.ts";
import { gainV, trafficV } from "./game-types.ts";
import { KICK_AFTER_CRASH, KICK_APART, SHAKE } from "./game-pad.ts";
import type { Presses } from "./game-film.ts";
import { encodeShow, exportClock, type ExportOptions, type ExportSink } from "../export.ts";

// three 0.187 renamed PostProcessing to RenderPipeline; the typings (0.182) only know the old name (as main.ts).
const RenderPipeline: typeof PostProcessing = (WEBGPU as unknown as { RenderPipeline?: typeof PostProcessing }).RenderPipeline ?? PostProcessing;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
const track = (params.get("track") || "sk8er-boi").replace(/[^a-z0-9-]/g, "");
const seedAsk = params.get("seed");
const info = $<HTMLDivElement>("info");
// (`?embed=1`: the drive as the player's show view, on the player's clock, with no audio and no controls of its own:
// show-view.ts. The picture fills the page from the first: its size is read once, below)
const host = hostOf();
if (host) document.body.classList.add("bare");
// (`?export=1`: drawn frame by frame for scripts/export.mjs, as the concert's page is: no audio, and no clock of its own
// once the script has asked)
const exportMode = !host && params.get("export") === "1";
// (`?game=1`: the drive as a game, docs/DRIVE-GAME-PLAN.md: four lanes alike, every car met on something in the music,
// and the player steering between them: game-page.ts. In the player it is the game on the player's own song, its
// transport and its keys: show-view.ts, GameSeat)
const gameMode = params.get("game") === "1" && (!host || !!host.game);
const seat = gameMode ? host?.game ?? null : null;
if (gameMode) document.body.classList.add("game");
/** The load's steps as the browser's own marks, as the concert page's (scripts/loadtime.mjs reads them). */
const mark = (name: string) => performance.mark(`load:${name}`);
const look: Look = ((["now", "rain", "synth", "lines"] as const) as readonly string[]).includes(params.get("look") ?? "") ? (params.get("look") as Look) : "synth";

/** How thick the air is by district (FogExp2's density): the highway sees far, a tunnel little. */
const FOG: Record<District, number> = { outskirts: 0.0042, downtown: 0.0055, ramp: 0.0045, highway: 0.0026, tunnel: 0.012, waterfront: 0.0032, strip: 0.006 };
/** 0..1 eased at both ends (x clamped to 0..1). */
const smoothstep01 = (x: number): number => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };

/** The library's title of a song ("Artist - Song") as the two; null where it is not made so. */
const titled = (title?: string | null): { artist: string; song: string } | null => { const parts = cleanTitle(title ?? "").split(" - "); return parts.length >= 2 ? { artist: parts[0], song: parts.slice(1).join(" - ") } : null; };

async function start() {
  info.textContent = `reading ${track}...`;
  const res = await fetch(`/maps/${track}.json`);
  if (!res.ok) throw new Error(`no song map for ${track} (${res.status})`);
  const raw = await res.json();
  // (under the player this page shares its thread with the player's and with the show it takes over from: the build
  // takes a breath wherever it has had the thread a while, pace.ts)
  const breathe = breather();
  mark("map");
  const song = driveSong(raw, seedAsk && /^\d+$/.test(seedAsk) ? Number(seedAsk) : undefined);
  const { route, reading } = song;
  const title = await fetch(`/api/track?track=${track}`).then((r) => r.json()).then((j: { title?: string | null }) => j.title).catch(() => null);
  ($<HTMLInputElement>("seed")).value = String(song.seed);
  mark("song");

  // ---- the renderer
  const canvas = $<HTMLCanvasElement>("view");
  const asked = /^(\d+)x(\d+)$/.exec(params.get("res") ?? "");
  const fixed = params.get("res") === "1440" ? [2560, 1440] : asked ? [Number(asked[1]), Number(asked[2])] : null;
  const renderer = new WebGPURenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  await renderer.init();
  const tone = params.get("tone");
  // (the mock-up looks on Neutral: AgX bleaches a saturated neon toward white)
  renderer.toneMapping = tone === "neutral" ? NeutralToneMapping : tone === "aces" ? ACESFilmicToneMapping : tone === "agx" ? AgXToneMapping : look === "now" ? AgXToneMapping : NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  const size = () => {
    // (the game's own setting makes it smaller, for a slower card: the page stretches it over the window)
    const part = Math.min(devicePixelRatio, 1.5) * (exportMode ? 1 : game?.dial.pic ?? 1);
    const w = fixed ? fixed[0] : Math.round(canvas.clientWidth * part);
    const h = fixed ? fixed[1] : Math.round(canvas.clientHeight * part);
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };

  // ---- the scene: sky, air, city, car
  const scene = new Scene();
  const U = cityUniforms();
  const sky = { horizon: uniform(new Color(0.05, 0.02, 0.07)), zenith: uniform(new Color(0.002, 0.002, 0.006)), sun: uniform(new Vector3(0, 0.07, -1)), sunPhase: uniform(0) };
  scene.backgroundNode = (() => {
    const d = positionWorldDirection as N;
    const up = max(d.y, 0);
    const glow = exp(up.mul(-7)).add(exp(up.mul(-40)).mul(0.6));
    // (the low end's swell of the whole sky: not the synth's, whose sky is the pads' and whose bass is the ground's)
    const boom = look === "synth" ? float(1) : float(1).add(U.sub.mul(1.4));
    // the outlined looks' stars: twinkling, a few flaring on the hats
    // (each axis offset to stay positive: TSL's hash takes its seed as an unsigned int, and a negative one saturated to
    // 0, so the half of the sky the drive faces had no stars; the largest seed, about 9.3 million, is exact in a float)
    const cellS = floor(d.x.mul(520).add(521)).add(floor(d.y.mul(520).add(521)).mul(1013)).add(floor(d.z.mul(520).add(521)).mul(7919));
    const starH = hash(cellS.add(77));
    // (the synth's stars twinkle with the hats, some of them each hat; the others' at paces of their own)
    const twinkle = look === "synth" ? step(hash(cellS.add(U.hatStep.mul(37)).add(0.5)), 0.35).mul(U.hats).mul(1.1).add(0.6) : sin(U.time.mul(hash(cellS.add(5)).mul(4).add(1)).add(starH.mul(40))).mul(0.35).add(0.65);
    const stars = step(0.9986, starH).mul(smoothstep(0.06, 0.3, up)).mul(twinkle).mul(float(0.7).add(U.meters.z.mul(0.8)));
    // the sun at the road's far end: in the synth a disc from the section's colour to gold, cut by bands in its lower
    // half that run down on the beat, swelling with the low end; in the lines its outline and the bands' lines
    const r = length(d.sub(sky.sun));
    const rel = d.y.sub(sky.sun.y).div(0.24);
    const flow = (look === "synth" ? U.tm : U.time).mul(0.12);
    if (look === "lines") {
      const wr = fwidth(r).mul(1.4).add(1e-5);
      const ring = float(1).sub(smoothstep(0, wr, abs(r.sub(0.24))));
      const bandY = fract(rel.mul(6).sub(flow));
      const wb = fwidth(rel.mul(6)).mul(1.4).add(1e-5);
      const bands = float(1).sub(smoothstep(0, wb, min(bandY, float(1).sub(bandY)))).mul(step(r, 0.24)).mul(step(rel, 0.05));
      const sunL = U.primary.mul(ring.add(bands.mul(0.7)).mul(float(0.9).add(U.meters.x.mul(0.8)).add(U.drop.mul(2))));
      return sky.horizon.mul(exp(abs(d.y).mul(-90)).mul(0.5)).add(vec3(stars).mul(0.55)).add(sunL);
    }
    if (look === "synth") {
      // (the pads' home, music.ts: their swelling lifts the horizon's glow, brighter and half as high again)
      const base = mix(sky.zenith, sky.horizon, exp(up.mul(U.pads.mul(4).sub(12.5))).mul(U.pads.mul(0.6).add(0.55)).add(exp(up.mul(-40)).mul(U.pads.mul(0.5).add(0.3))).mul(float(1).add(U.drop.mul(0.4))));
      // the sun (the review of 2026-12-17: it was a 27-degree cream disc, its bands behind the skyline): 0.15 across, low
      // on the road's far end, its own sunset (gold, orange, hot pink: no longer the section's colour, which made a green
      // song's sun yellow-green), kept under the bloom's full strength so its colours hold; seven bands cut across its
      // lower half, wider toward the bottom, stepping down one band a beat; its edges smoothed over a pixel
      const R = 0.15;
      const rs = d.y.sub(sky.sun.y).div(R);
      const q = float(0.1).sub(rs);
      const P = 1.1 / 7;
      const k = fract(q.div(P).sub(sky.sunPhase));
      const gapFrac = mix(0.19, 0.85, clamp(q.div(1.1), 0, 1));
      const wk = fwidth(q.div(P)).add(1e-5);
      const gap = smoothstep(gapFrac.sub(wk), gapFrac.add(wk), k).oneMinus().mul(step(0, q));
      const top = vec3(1.0, 0.776, 0.107).mul(0.9), middle = vec3(1.0, 0.254, 0.047).mul(0.85), bottom = vec3(1.0, 0.027, 0.246).mul(0.8);
      const sunCol = mix(mix(bottom, middle, smoothstep(-1, 0, rs)), top, smoothstep(0, 1, rs)).mul(float(0.9).add(U.meters.x.mul(0.2)));
      const fr = fwidth(r).add(1e-5);
      const disc = float(1).sub(smoothstep(float(R).sub(fr), float(R).add(fr), r)).mul(gap.oneMinus());
      const halo = vec3(1.0, 0.12, 0.3).mul(exp(r.mul(-6)).mul(float(0.09).add(U.drop.mul(0.25))));
      return base.add(halo).add(sunCol.mul(disc)).add(vec3(stars)).mul(boom);
    }
    return mix(sky.zenith, sky.horizon, glow).mul(boom);
  })();
  const fog = new FogExp2(new Color(0.03, 0.012, 0.04), FOG.downtown);
  scene.fog = fog;
  // the cars, modelled in Blender (models.ts)
  info.textContent = "loading the cars...";
  const hero: Hero = (params.get("car") ?? "") in HEROES ? (params.get("car") as Hero) : "sleek";
  const models = await loadCars(hero);
  mark("cars");
  const t0 = performance.now();
  // (`?kit=0`: the synth's rows as boxes, as before the world pass's phase 2, to compare and to measure; `kitnear=` and
  // `kitmid=` move the kit's rings, city.ts's KIT_RINGS, in metres)
  // (the band laid out for the city to play: music.ts; `?musicoff=` leaves homes empty: lead, wires, bass,
  // guitar, kick, snare, hats, pads, swell, breath, drop, eq)
  const musicOff = new Set((params.get("musicoff") ?? "").split(",").filter(Boolean));
  await breathe();
  const band = planMusic(song.map, reading);
  // (the song's spectrum, for the far city's equalizer: worked out from its audio on a thread of its own meanwhile;
  // `?musicoff=eq` without)
  let spectrum: { bars: Spectrum; since: number } | null = null;
  // (what has been asked of this page, and may have changed a paused picture: this, a key, a click)
  let pokes = 0;
  const spectrumReady = look !== "synth" || musicOff.has("eq") ? Promise.resolve(false) : new Promise<boolean>((done) => {
    const worker = new Worker(new URL("./spectrum-worker.ts", import.meta.url), { type: "module" });
    const end = (bars: Spectrum | null) => { worker.terminate(); if (bars?.frames) spectrum = { bars, since: performance.now() }; pokes++; done(!!bars?.frames); };
    worker.onmessage = (e: MessageEvent<Spectrum | null>) => { mark("spectrum"); end(e.data); };
    worker.onerror = () => end(null);
    worker.postMessage(new URL(`/audio/${track}.wav`, location.href).href);
  });
  await breathe();
  // the game's traffic, planned before the city: the drive's own is out, and the side streets' traffic waits for the
  // game's cars at the crossings as it did for the drive's (life-plan.ts reads the route's meetings)
  // (its code loaded only here: the drive, the player's among them, has none of it)
  const names = titled(title);
  const game = gameMode ? new (await import("./game-page.ts")).GamePage(song, band, $("gamebar"), $("gamehud"), names ?? { song: cleanTitle(title ?? "") || track, artist: "" }) : null;
  if (game) {
    route.overtakes = game.plan.cars.map((c) => ({ t: (c.t + c.gone) / 2, speed: trafficV(vAt(route, c.t)) }));
    route.meetings = [];
  }
  const city = await buildCity(route, U, look, models.traffic, {
    breathe, game: game ? { cars: game.plan.cars, works: game.plan.works, slaloms: game.plan.slaloms, weaves: game.plan.weaves } : undefined,
    music: musicOff.has("wires") ? undefined : band, leadOff: musicOff.has("lead"),
    kit: params.get("kit") !== "0", grid: params.get("grid") !== "0", gridFill: params.get("gridfill") !== "0", kitOut: Number(params.get("kitout")) || undefined, gridReach: Number(params.get("gridreach")) || undefined, freeway: params.get("freeway") !== "0", landmarks: params.get("landmarks") !== "0", ground: params.get("ground") !== "0", groundOff: (params.get("groundoff") ?? "").split(",").filter(Boolean), reflectSamples: params.has("rsamples") ? Number(params.get("rsamples")) : 4, mirror: { scale: params.has("rscale") ? Number(params.get("rscale")) : undefined, lod: params.has("rlod") ? Number(params.get("rlod")) : undefined, wet: params.has("wet") ? Number(params.get("wet")) : undefined, wobble: params.has("rwob") ? Number(params.get("rwob")) : undefined, calm: params.has("rcalm") ? Number(params.get("rcalm")) : undefined }, near: params.has("kitnear") ? Number(params.get("kitnear")) : undefined,
    mid: params.has("kitmid") ? Number(params.get("kitmid")) : undefined,
    // (the song's names for a few signs: phase 6, the title the library gives, "Artist - Song")
    names,
  });
  // its cover on a few billboards, once loaded (the dev server's /cover/<slug>.png; none, the loops)
  const coverLoaded = loadCover(`/cover/${encodeURIComponent(track)}.png`).then((c) => city.setCover(c)).catch(() => city.setCover(null));
  scene.add(city.group);
  mark("city");
  await breathe();
  // the vistas' crossings, found in the city grid (vista.ts): for each shot that asks for one, and for the camera menu's
  route.shots = placeVistas(route, city.grid);
  // the close's camera rolls on behind the car as it slows, then rises 30 m straight up: it stops at the spot nearest
  // where it would that is clear of what is over the road (city.overheads) with 2 m to spare, within 14 m, or the
  // clearest (a cut begins it, so a little faster or slower at first is not seen)
  {
    const c = route.shots[route.shots.length - 1];
    if (c?.shot === "close" && c.plant !== undefined) {
      const run0 = (vAt(route, c.t) * closeSlow(route.sound.last - c.t)) / 2;
      let best = run0, most = -Infinity;
      for (let k = 0; k <= 56; k++) {
        const run = run0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.5, at = c.plant - CLOSE_BACK + run;
        const room = city.overheads.reduce((m, o) => Math.min(m, Math.abs(at - o.s) - o.half), 99);
        if (room > most) { most = room; best = run; }
        if (room >= 2) break;
      }
      c.run = best;
    }
  }
  const vistaXs = city.grid ? vistaCrossings(city.grid) : [];
  const heldVistas = new Map<number, VistaCam | null>();
  // (`?traffic=0`: no other cars, to measure what they cost)
  if (params.get("traffic") === "0") city.traffic.group.visible = false;
  game?.show(city.traffic, city.works);
  const paints = ["#20202a", "#3a1a5c", "#103a44", "#5a1626", "#d0d4de", "#1a2a5a"];
  const car = buildCar(U, paints[song.seed % paints.length], look, models.hero, sky);
  scene.add(car.group);
  // everything but the car turned down to DIM (the owner on 2026-12-19, on trying it: "i like it with dim set to 0.7. i
  // think with everything we'd added, the combined brightness and bloom and stuff was getting too strong"): the whole
  // picture with its bloom, as a screen's brightness is, and the car's own light up by as much, so it stays as it was.
  // The power: 0.9 takes a tenth off a verse as shown, after the tone mapping and the grade. `?dim=1` is full; the D key
  // goes between the two
  const DIM = look === "synth" ? 0.7 : 1;
  /** ... and as bright as it is with star power (the game's). */
  const STARLIT = 1;
  const dimTo = Math.max(0.3, Math.min(1, Number(params.get("dim") ?? DIM) || DIM));
  const dimU = uniform(1), carUp = uniform(1);
  let dimAt = 1, dimOwn = 1, shone = 0;
  const setDim = (d: number) => { const k = d ** 1.45; dimAt = d; dimU.value = k; carUp.value = 1 / k; };
  const carMats = new Set<WEBGPU.MeshBasicNodeMaterial>();
  car.group.traverse((o) => { const m = (o as { material?: unknown }).material; for (const x of Array.isArray(m) ? m : m ? [m] : []) carMats.add(x as WEBGPU.MeshBasicNodeMaterial); });
  for (const m of carMats) m.colorNode = ((m.colorNode ?? materialColor) as N).mul(carUp);
  setDim(dimTo);
  await breathe();
  const outlined = look === "synth" || look === "lines";
  const ridge = outlined ? buildMountains(U, look, song.seed) : null;
  // (none in the synth since 2026-12-19: lines in the air, "those aren't attached to anything in the world", the owner; and
  // nothing in the song to hear for them; `?streaks=1` has them back)
  const streaks = look === "lines" || (look === "synth" && params.get("streaks") === "1") ? new Streaks(U, look) : null;
  if (ridge) scene.add(ridge);
  if (streaks) scene.add(streaks.mesh);
  // the city's life (world phase 7, life.ts, people.ts): the traffic on the city grid's streets, the people on its
  // pavements. (`?life=0` none of it, and part by part `?lifeoff=cars,people`, to compare and to measure)
  const lifeOff = new Set(params.get("life") === "0" ? ["cars", "people", "trains", "boats", "sky", "steam"] : (params.get("lifeoff") ?? "").split(",").filter(Boolean));
  await breathe();
  const streetCars = city.streets && city.lanes && !lifeOff.has("cars") ? new StreetCars(route, U, look, models.traffic, city.streets, city.lanes) : null;
  if (streetCars) { streetCars.signals = (t) => signalTime(band, t, CYCLE_T); scene.add(streetCars.group); }
  await breathe();
  const peoplePlan = city.grid && !lifeOff.has("people") ? planPeople(route, city.grid, city.streets, city.lanes) : null;
  await breathe();
  const people = peoplePlan ? new People(route, U, look, peoplePlan, city.lanes) : null;
  if (people) scene.add(people.group);
  // the trains and the boats (movers.ts)
  await breathe();
  const movers = !lifeOff.has("trains") || !lifeOff.has("boats") ? new Movers(route, look, city.grid, city.streets, city.water, city.yards, { trains: !lifeOff.has("trains"), boats: !lifeOff.has("boats") }) : null;
  if (movers) scene.add(movers.group);
  // the sky: aircraft, the landing stream, helicopters, drones, searchlights (skylife.ts)
  await breathe();
  const skyLife = !lifeOff.has("sky") ? new SkyLife(route, city.landmarks, look === "synth" && !musicOff.has("drop") ? city.roofs(band.drops) : []) : null;
  if (skyLife) scene.add(skyLife.group);
  // the steam: manholes on the strip and downtown, the strip's road, the refinery (steam.ts)
  await breathe();
  const steam = !lifeOff.has("steam") ? new Steam(planSteam(route, city.streets, city.stacks)) : null;
  if (steam) scene.add(steam.group);
  const built = performance.now() - t0;
  mark("life");

  const camera = new PerspectiveCamera(58, 16 / 9, 0.3, 6000);
  // (it sees what the water's mirror leaves out, and that mirror's camera is made from it: ground.ts)
  city.forCamera(camera);
  size();
  addEventListener("resize", size);
  // (the game's picture changes its height with the rows of its controls too)
  if (gameMode) new ResizeObserver(size).observe(canvas);

  // ---- the picture: bloom, a vignette, a drop's punch, a grain
  const post = new RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  // (the lighting pass, phase 8, 2026-12-18, tried three's screen-space reflections, bounced light and temporal
  // anti-aliasing here: none earned its place in this picture, drawn already lit, of flat facets and thin lines;
  // docs/DRIVE-WORLD-PLAN.md section 14)
  const color = scenePass.getTextureNode() as N;
  const bloomAt: Record<Look, [number, number, number]> = { now: [0.7, 0.5, 0.85], rain: [0.8, 0.55, 0.8], synth: [0.9, 0.25, 0.45], lines: [0.8, 0.3, 0.55] };
  const bloomNode = bloom(color, ...bloomAt[look]) as N;
  const bloomBase = bloomAt[look][0], bloomKnee = bloomAt[look][2];
  if (look === "synth") {
    // a soft knee: only what is over the threshold glows (three's own pass gates at it and sends the whole of a bright
    // line on, so every line glowed in full: the review of 2026-12-17's "bloom veil")
    bloomNode.highPassFn = Fn(({ input, threshold }: { input: N; threshold: N }) => {
      const v = luminance(input.rgb);
      return input.mul(max(v.sub(threshold), 0).div(max(v, 1e-4)));
    });
  }
  // a drop's first moment: the picture's lights pushed up (a brightness punch: added white lifted every black to grey)
  const punch = uniform(0);
  const vig = float(1).sub(smoothstep(0.35, 1.25, length((screenUV as N).sub(0.5).mul(vec2(1.6, 1.0))))) as N;
  // speed: the picture drawn out from the road's vanishing point toward the edges, by the car's speed (the synth's;
  // none from straight above: the owner on 2026-12-17, "it would be nice to feel like we were moving even faster")
  const vp = uniform(new Vector2(0.5, 0.5)), speedBlur = uniform(0);
  let sharp = color;
  if (look === "synth" && params.get("blur") !== "0") {
    const uv0 = screenUV as N;
    const away = uv0.sub(vp);
    const edge = smoothstep(0.12, 0.6, length(away.mul(vec2(1.78, 1))));
    // by the depth: driving on, a thing slides across the picture by about the inverse of its distance, so the walls
    // beside the road streak and the far city stays sharp (it was the same blur at every depth: the owner on 2026-12-17,
    // "distant building are also very blurry"); in full to BLUR_NEAR, a tenth of it ten times as far, none on the sky
    const BLUR_NEAR = 30;
    const dist = max((scenePass.getViewZNode() as N).negate(), 1);
    const reach = speedBlur.mul(min(float(BLUR_NEAR).div(dist), 1));
    let acc = color as N;
    const TAPS = 6;
    for (let k = 1; k <= TAPS; k++) acc = acc.add((color as N).sample(uv0.sub(away.mul(reach.mul(k / TAPS)))));
    sharp = mix(color, acc.div(TAPS + 1), edge);
  }
  let picture = sharp.add(bloomNode).mul(vig.mul(0.35).add(0.65)).mul(float(1).add(punch)).mul(dimU) as N;
  if (look === "rain") {
    // the rain: thin streaks falling down the picture, slanting a little: a column in twelve carries drops, three to a
    // screen's height, each column its own speed, phase and brightness (near drops bright, far ones faint)
    const sc = screenCoordinate as N;
    const col = floor(sc.x.add(sc.y.mul(0.1)).div(2));
    const on = step(0.92, hash(col.add(911)));
    const speed = hash(col.add(47)).mul(1.5).add(2.2);
    // (falling: the phase runs against time; a faint tail above, the drop's head bright below)
    const ph = fract(sc.y.div(480).sub(U.time.mul(speed)).add(hash(col.add(3)).mul(13)));
    const streak = smoothstep(0, 0.1, ph).mul(smoothstep(0.14, 0.125, ph)).mul(on);
    const near = hash(col.add(77)).mul(hash(col.add(78))).mul(0.16).add(0.03);
    picture = picture.add(vec3(0.6, 0.66, 0.8).mul(streak.mul(near)));
  }
  // the game's: the city's light by its power (game-power.ts), the car, the traffic and the road's lines drawn up by as much.
  // By the colours alone: `dimU` goes over the alpha too, which the tone mapping divides out again, so it turns down what
  // has been tone-mapped; drawn up by ten and turned down so, the brightest came out grey
  const cityU = uniform(1);
  if (gameMode) picture = vec4(picture.rgb.mul(cityU), picture.a) as N;
  // the grain after the tone mapping, in the picture's own values, moving every frame (before, the toe crushed it and
  // it stood still: dirt on the screen), a little more in the light than in the black
  post.outputColorTransform = false;
  const frameNo = uniform(0);
  let shown = renderOutput(picture) as N;
  if (look === "synth") {
    // the grade (the review of 2026-12-17, item 16): a mild S-curve on the shown picture, then its shadows lifted toward
    // indigo (a few levels of blue in the black, no grey)
    const c = shown.rgb as N;
    // (a build drains the colours as it climbs: the tension a drop lets go)
    const s0 = mix(c, c.mul(c).mul(float(3).sub(c.mul(2))), 0.2);
    const sc = mix(s0, vec3(luminance(s0)), U.build.mul(U.build).mul(0.6));
    const lift = vec3(0.006, 0.0015, 0.014).mul(float(1).sub(smoothstep(0, 0.08, luminance(sc))));
    shown = vec4(sc.add(lift), shown.a) as N;
  }
  const grainN = (interleavedGradientNoise((screenCoordinate as N).xy.add(frameNo.mul(5.588238))) as N).sub(0.5);
  // the opening's fade up from black and the close's down to it (route.ts FADE_IN, FADE_OUT: `?fade=0` none)
  // (and the breath held before a drop or a build's landing, music.ts: the picture dimmed over its last beat, back on it)
  const fadeU = uniform(1), breathU = uniform(0);
  post.outputNode = vec4((shown.add(vec3(grainN.mul(2.4 / 255).mul(luminance(shown.rgb).add(0.35)))) as N).rgb.mul(fadeU).mul(float(1).sub(breathU)), 1);

  // ---- the clock, on the audio (as the band page's); under the player, the player's own, and no audio here
  const audio = new Audio();
  if (!host && !exportMode) audio.src = `/audio/${track}.wav`;
  audio.preload = "auto";
  audio.muted = params.get("mute") === "1";
  ($<HTMLInputElement>("mute")).checked = audio.muted;
  const duration = route.duration;
  let free = Number(params.get("t") ?? 0) || 0, freeSince = performance.now(), playing = false;
  const now = (): number => {
    if (host) { const c = host.clock(); return c.ended ? duration : Math.max(0, Math.min(duration, c.t)); }
    if (playing && !audio.paused && audio.readyState >= 2) return audio.currentTime;
    if (playing) return free + (pace * (performance.now() - freeSince)) / 1000;
    return free;
  };
  // (the game's end when the city is out of power: the song winds down like a tape, its pitch with it)
  let pace = 1;
  const setPace = (p: number) => { if (p === pace) return; free = now(); freeSince = performance.now(); pace = p; audio.playbackRate = Math.max(0.07, p); };
  // (what a crash does to the sound: game-sound.ts, loaded for the game alone)
  const sound = gameMode && !exportMode ? new (await import("./game-sound.ts")).Sound(`/audio/${track}.wav`, seat?.song ?? audio, seat ? () => seat.volume() : undefined) : null;
  if (gameMode) audio.preservesPitch = false;
  // the game's hold on the song: this page's own, or the player's, once the game is up there (it is loaded while another
  // show of the song is still playing it)
  let up = !host, seeksSeen = -1;
  const running = (): boolean => up && (host ? host.clock().playing : playing);
  /** (under the player the song's place is moved from there too) */
  const moved = () => { if (!seat || !up) return; const n = host!.clock().seeks ?? seeksSeen; if (n !== seeksSeen) { seeksSeen = n; game?.seek(); sound?.quiet(); } };
  const tape = (rate: number) => { const loud = Math.max(0, Math.min(1, (sound?.loud ?? 1) * Math.sqrt(rate))); if (seat) seat.tape(rate, loud); else { setPace(rate); if (audio.volume !== loud) audio.volume = loud; } };
  // the gamepad (game-pad.ts), read once a frame whether the picture is drawn or not; loaded behind another view the game
  // leaves it alone
  const pads = gameMode ? new (await import("./game-pad.ts")).Pads() : null;
  const padded = () => {
    const was = pads!.here, pushed = pads!.poll();
    // (the cards name its buttons)
    if (pads!.here !== was) game!.changed?.();
    // (another view asked for, this one is still steered till that is there, as by the keys, and no more than that)
    const mine = !seat || seat.mine();
    if (!pushed.length || !up || (!mine && !running())) return;
    // (a pad is told to every page in sight, also while it plays something else: nothing is started here but from the window
    // in use; what is being driven is driven on)
    if ((!running() || game!.finished) && !inUse()) return;
    pokes++; moved(); sound?.wake();
    for (const { press, ago } of pushed) {
      if (!mine && press !== "left" && press !== "right") continue;
      const t = Math.max(0, now() - (running() ? ago : 0)), key = (code: string) => game!.key({ code, ctrlKey: false, metaKey: false, altKey: false }, t, running());
      if (press === "left" || press === "right") key(press === "left" ? "ArrowLeft" : "ArrowRight");
      else if (press === "again") key("KeyR");
      else if (press === "next") { if (game!.finished && game!.next()) game!.skip?.(); }
      // (as Space: past the lights going out, the song again when it is over; and Start pauses, which A in mid-run does not)
      else if (!key("Space")) { if (!running()) game!.go?.(); else if (press === "pause") play(false); }
    }
  };
  const inUse = (): boolean => { try { return (host ? window.parent : window).document.hasFocus(); } catch { return true; } };
  // the screen kept on while a song is driven: a pad is no use of the machine to Windows, which would turn it off
  let awake: WakeLockSentinel | null = null, askedAt = -Infinity;
  const wakeful = (on: boolean) => {
    if (!on) { if (awake) { void awake.release().catch(() => { /* gone already */ }); awake = null; } return; }
    if ((awake && !awake.released) || performance.now() - askedAt < 20000) return;
    askedAt = performance.now();
    navigator.wakeLock?.request("screen").then((l) => { awake = l; }).catch(() => { /* the screen does as it is set */ });
  };
  /** the pad's kick: the last hit it was given, and when it was last shaken (the song's time, s) */
  let kicked = -Infinity, shaken = -Infinity;
  const play = (on: boolean) => {
    if (seat) { if (!on) sound?.quiet(); seat.play(on); return; }
    free = now(); freeSince = performance.now();
    playing = on;
    if (!on) sound?.quiet();
    $("play").textContent = on ? "pause" : "play";
    if (on) { audio.currentTime = free; audio.play().catch(() => { /* no audio: the clock runs on its own */ }); } else audio.pause();
  };
  const seekTo = (t: number) => { game?.seek(); sound?.quiet(); if (seat) { seat.seek(t); return; } free = Math.max(0, Math.min(duration, t)); freeSince = performance.now(); audio.currentTime = free; };
  $("play").onclick = (e) => { sound?.wake(); if (game?.restart && !playing && game.finished) game.restart(); else play(!playing); (e.currentTarget as HTMLElement).blur(); };
  ($<HTMLInputElement>("mute")).onchange = (e) => { audio.muted = (e.target as HTMLInputElement).checked; if (audio.muted) sound?.quiet(); };
  const seek = $<HTMLInputElement>("seek");
  seek.oninput = () => seekTo(Number(seek.value) * duration);
  // (kept in focus it stopped following the song, and took the arrows)
  seek.onchange = () => seek.blur();
  ($<HTMLInputElement>("seed")).onchange = (e) => { const v = (e.target as HTMLInputElement).value; if (/^\d+$/.test(v)) { params.set("seed", v); if (gameMode) params.delete("t"); else params.set("t", now().toFixed(1)); location.search = params.toString(); } };
  // (this page as the game, or the game as this page: the same song and seed; a game from its start, the drive from here)
  const link = $<HTMLAnchorElement>("gamelink");
  if (gameMode) link.textContent = "back to the drive";
  link.onclick = (e) => { e.preventDefault(); if (gameMode) { params.delete("game"); params.set("t", now().toFixed(1)); } else { params.set("game", "1"); params.delete("t"); } location.search = params.toString(); };
  const pick = $<HTMLSelectElement>("track");
  if (!host) fetch("/api/player/state").then((r) => r.json()).then((s: { tracks?: { slug: string; title?: string; artist?: string; status?: string }[] }) => {
    const ready = (s.tracks ?? []).filter((x) => x.status === "ready").map((x) => ({ slug: x.slug, label: `${x.artist ?? ""}${x.artist ? " – " : ""}${cleanTitle(x.title ?? x.slug)}` }));
    ready.sort((a, b) => a.label.localeCompare(b.label));
    if (!ready.some((x) => x.slug === track)) ready.unshift({ slug: track, label: title ?? track });
    pick.innerHTML = ready.map((x) => `<option value="${x.slug}"${x.slug === track ? " selected" : ""}>${x.label.replace(/</g, "&lt;")}</option>`).join("");
  }).catch(() => { pick.innerHTML = `<option>${track}</option>`; });
  pick.onchange = () => { params.set("track", pick.value); params.delete("seed"); params.delete("t"); location.search = params.toString(); };
  const camAsk = params.get("cam") as Shot | null;
  const camPick = $<HTMLSelectElement>("cam");
  camPick.innerHTML = ["", "chase", "high", "low", "front", "aerial", "flyby", "vista", "open", "close"].map((c) => `<option value="${c}"${c === (camAsk ?? "") ? " selected" : ""}>${c || "the song's"}</option>`).join("");
  let camHold: Shot | null = camAsk;
  camPick.onchange = () => { camHold = (camPick.value || null) as Shot | null; camPick.blur(); };
  addEventListener("keydown", (e) => {
    // (under the player the keys are the player's, which hands the game its own: `__show.game`, below)
    if (host) { if (host.key({ code: e.code, key: e.key, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey, repeat: e.repeat })) e.preventDefault(); return; }
    const on = e.target as HTMLInputElement, list = on.tagName === "SELECT";
    if (e.isTrusted) sound?.wake();
    if (game) {
      // the game's keys: steering in place of the seek and the brightness, and of what a slider, a box or (while it plays)
      // a list left in focus would do with them; of the drive's own only play and hide
      if ((list && !playing) || (on.tagName === "INPUT" && on.type !== "range" && on.type !== "checkbox")) return;
      if (game.key(e, now(), playing)) { pads!.drop(); e.preventDefault(); if (on !== document.body) on.blur?.(); return; }
      if (list || (e.code !== "Space" && e.code !== "KeyH")) return;
    } else if (list || on.tagName === "INPUT") return;
    // (held down it is one press; and the game takes none until its city is up)
    if (e.code === "Space") { e.preventDefault(); if (!e.repeat && (!game || game.restart)) play(!playing); }
    if (e.key === "h" || e.key === "H") { document.body.classList.toggle("bare"); size(); }
    if (e.key === "s" || e.key === "S") void shot(`drive-${track}-${now().toFixed(1)}`);
    if (e.key === "d" || e.key === "D") setDim(dimU.value < 1 ? 1 : dimTo < 1 ? dimTo : 0.7);
    if (e.key === "ArrowRight") seekTo(now() + 5);
    if (e.key === "ArrowLeft") seekTo(now() - 5);
  });
  if (params.get("ui") === "0") { document.body.classList.add("bare"); size(); }
  // (the game waits for the player: with the page out of sight the song would go on and the cars with it. No frame comes
  // after that to put its sound right again)
  if (game) document.addEventListener("visibilitychange", () => { if (document.hidden && running()) { play(false); tape(1); } });
  // what this page has been asked since it opened (a key, a press, its size changed): a paused drive at rest is drawn
  // again when it moves, as the concert is (pace.ts: Rest)
  if (host) {
    for (const ev of ["keydown", "pointerdown", "pointerup", "resize"]) addEventListener(ev, () => { pokes++; }, { capture: true, passive: true });
    addEventListener("pointerdown", () => host.pointer?.(), true);
  }

  // ---- the music, read each frame
  const hitTimes = Object.fromEntries(Object.entries(route.hits).map(([k, v]) => [k, Float64Array.from(v, (h) => h[0])])) as Record<keyof Route["hits"], Float64Array>;
  const env = (lane: keyof Route["hits"], t: number, decay: number): number => {
    const k = upper(hitTimes[lane], t) - 1;
    if (k < 0) return 0;
    const [ht, vel] = route.hits[lane][k];
    return Math.min(1, vel) * Math.exp(-(t - ht) / decay);
  };
  const lampT = Float64Array.from(route.lamps, (l) => l.t);
  const voiceNotes = route.notes.filter((n) => n.side === -1);
  const voiceT0 = Float64Array.from(voiceNotes, (n) => n.t0);
  const dropStarts = reading.drops.map((b) => reading.bars[b]?.start ?? -99);
  // the blast at the song's moments (the outlined looks'; a drop's first kick, a chorus's): sparks, embers, the wall of
  // light; it sets the road's rings too
  // (`?blast=0` leaves it out, rings and all, to measure what it costs)
  const blast = outlined && params.get("blast") !== "0" ? new Blast(route, U, look, dropStarts) : null;
  if (blast) scene.add(blast.group);
  const colours = { primary: new Color(), secondary: new Color(), accent: new Color(), night: new Color() };
  const tmp = new Color();
  let voiceEnv = 0, level = 0.5, fogD = fog.density, lastT = -1, carT = -1;
  const meters = [0, 0, 0, 0];
  const KEYS = ["primary", "secondary", "accent", "night"] as const;
  const leadT0 = Float64Array.from(band.lead, (n) => n.t0), slots = new Float32Array(LEAD_SLOTS * 4);
  const THICK: Record<Look, number> = { now: 1, rain: 1.45, synth: 0.28, lines: 0.22 };
  let frameCount = 0;

  /** The aerial camera looks at the road this far ahead of the car (m): from AERIAL_BACK behind and AERIAL_UP high, about
   *  38 degrees down, the car in the picture's lower third. A vista's camera eases in toward the road this fast (m/s). */
  const AERIAL_AIM = 22, VISTA_PUSH = 2;
  /** A point in the road's frame at distance s, `side` right of the middle, `up` over the road. */
  const point = (s: number, side: number, up: number): Vector3 => { const f = frameAt(route, s); return new Vector3(f.x + f.rx * side, f.y + 0.1 + up, f.z + f.rz * side); };

  function frame(t: number) {
    // (the game first, wherever a frame comes from: where the car is hangs on it)
    if (game) { moved(); game.step(t, running()); }
    const s = sAt(route, t), v = vAt(route, t);
    const f = frameAt(route, s);
    const sec = sectionAt(route, s);
    const dt = lastT < 0 ? 1 / 60 : Math.max(0, Math.min(0.1, t - lastT));
    // (the first frame, and a seek: what eases from frame to frame is put where it would be, so a drive that comes up in
    // the middle of a song has that section's colours and air at once)
    const jump = lastT < 0 || t < lastT - 0.05 || t > lastT + 0.5;
    lastT = t;

    // the car on its lane, pitched on the ramps, leaning into the bends
    const ahead = frameAt(route, s + 2.5), behind = frameAt(route, s - 2.5);
    const pitch = Math.atan2(ahead.y - behind.y, 5);
    const bend = (ahead.heading - behind.heading) / 5;
    const kick = env("kick", t, 0.12);
    // (in the game where it is steered to, turned into the change and leaning a little out of it)
    const steer = game?.at(t) ?? { lat: CAR_LANE, v: 0 };
    U.carLat.value = steer.lat;
    car.group.position.set(f.x + f.rx * steer.lat, f.y + 0.1, f.z + f.rz * steer.lat);
    car.group.rotation.set(0, 0, 0);
    car.group.rotation.order = "YXZ";
    car.group.rotation.y = -f.heading - Math.max(-0.11, Math.min(0.11, Math.atan2(steer.v, Math.max(20, v)) * 0.35));
    car.group.rotation.x = pitch;
    car.group.rotation.z = -Math.max(-0.05, Math.min(0.05, bend * v * v * 0.0025)) + Math.max(-0.06, Math.min(0.06, steer.v * 0.0022));
    if (game) car.group.visible = game.carShown(t);
    for (const w of car.wheels) w.rotation.x = -s / 0.36;

    // the music into the city
    const bt = beatAt(route, t);
    const bar = bt.i >= 0 ? route.beats[bt.i].bar : 0;
    level += ((reading.bars[bar]?.level ?? 0.5) - level) * (jump ? 1 : Math.min(1, dt * 2));
    const vk = upper(voiceT0, t) - 1;
    const sounding = vk >= 0 && t < voiceNotes[vk].t1 ? 1 : 0;
    voiceEnv = Math.max(sounding, voiceEnv * Math.exp(-dt / 0.35));
    U.time.value = t; U.carS.value = s;
    U.kick.value = kick;
    U.snare.value = look === "synth" ? (musicOff.has("snare") ? 0 : curveAt(band.snare, t)) : env("snare", t, 0.08);
    U.snareN.value = upper(hitTimes.snare, t) % 997;
    U.hats.value = musicOff.has("hats") ? 0 : curveAt(band.hats, t);
    U.beacon.value = Math.max(U.snare.value as number, musicOff.has("swell") ? 0 : swellAt(band, t));
    U.thump.value = musicOff.has("kick") ? 0 : curveAt(band.thump, t);
    const pw = musicOff.has("drop") ? { power: 0, age: 999 } : powerAt(band, t);
    U.power.value = pw.power; U.dropAge.value = pw.age;
    U.tm.value = musicTime(band, t);
    U.flow.value = curveAt(band.flow, t) || t;
    U.strummed.value = curveAt(band.strummed, t);
    U.signalT.value = signalTime(band, t, CYCLE_T);
    U.hatStep.value = upper(hitTimes.hats, t);
    U.sub.value = env("sub", t, 0.6) * 0.6;
    U.voice.value = voiceEnv;
    U.level.value = level;
    U.windowGain.value = 0.75 + 0.6 * level;
    U.signGain.value = 0.55 + 0.75 * level;
    U.lampGain.value = (0.8 + 0.4 * level) * (look === "lines" ? 0.4 : 1);
    // the band's parts (music.ts): the lead's notes alight on the windows, the pads in the sky, the lamps' swell where
    // there are no drums, the bass's last seconds for its wave over the ground
    if (!musicOff.has("lead")) {
      leadSlots(band, leadT0, t, slots);
      const L = U.lead.array as Vector4[];
      for (let k = 0; k < LEAD_SLOTS; k++) L[k].fromArray(slots, k * 4);
      U.leadOn.value = curveAt(band.presence, t);
    }
    U.pads.value = musicOff.has("pads") ? 0.35 : curveAt(band.pads, t);
    U.swell.value = musicOff.has("swell") ? 0 : swellAt(band, t);
    writeTape(band, t, U.tape.image.data as Uint8Array, musicOff); U.tape.needsUpdate = true;
    // (the far city's equalizer: the bars of this moment, rising into view once they are worked out)
    if (spectrum) { writeBars(spectrum.bars, t, U.eq.image.data as Uint8Array); U.eq.needsUpdate = true; U.eqOn.value = Math.min(1, (performance.now() - spectrum.since) / 800); }
    city.move((U.tm.value as number) / band.beat);
    // the section's colours, eased in
    const ease = Math.min(1, dt * 1.5);
    for (const k of KEYS) colours[k].lerp(tmp.set(sec.colours[k]), jump ? 1 : ease);
    (U.primary.value as Color).copy(colours.primary); (U.secondary.value as Color).copy(colours.secondary); (U.accent.value as Color).copy(colours.accent);
    (U.bassCol.value as Color).setRGB(...bassTint(colours.primary.toArray() as [number, number, number]));
    (U.leadCol.value as Color).setRGB(...leadTint(colours.primary.toArray() as [number, number, number], colours.secondary.toArray() as [number, number, number]));
    // the air and the sky take the night colour of the section
    fogD += (FOG[sec.district] * THICK[look] - fogD) * (jump ? 1 : Math.min(1, dt * 0.8));
    fog.density = fogD;
    U.fogDensity.value = fogD;
    const horizon = sky.horizon.value as Color, zenith = sky.zenith.value as Color;
    if (look === "synth") {
      // a hot horizon in the section's colour, a violet night above; the haze the horizon's
      horizon.copy(colours.primary).multiplyScalar(0.35).lerp(tmp.setRGB(0.4, 0.06, 0.28), 0.3);
      zenith.setRGB(0.006, 0.001, 0.02);
      // (the haze a little of the horizon's colour, so the far city goes into the glow: it was nearly black, and the
      // mountains behind it brighter than it)
      fog.color.copy(horizon).multiplyScalar(0.25);
      // the sun ahead, where the road goes, low (its lower part on the horizon); its bands a beat further down at each
      // beat, the step eased over its first 120 ms
      const a = point(s, 0, 0), b = point(s + 900, 0, 0);
      (sky.sun.value as Vector3).set(b.x - a.x, 0, b.z - a.z).normalize().setY(0.13).normalize();
      const dur = bt.i >= 0 && bt.i + 1 < route.beatT.length ? route.beatT[bt.i + 1] - route.beatT[bt.i] : 0.5;
      const step01 = Math.min(1, (bt.f * dur) / 0.12);
      sky.sunPhase.value = Math.max(0, bt.i) + (1 - (1 - step01) * (1 - step01));
      (U.sunDir.value as Vector3).copy(sky.sun.value as Vector3);
    } else if (look === "lines") {
      horizon.copy(colours.secondary).multiplyScalar(0.6);
      zenith.setRGB(0, 0, 0);
      fog.color.setRGB(0, 0, 0);
    } else if (look === "rain") {
      // the city's light in the haze: the section's colour, glowing up from the horizon
      fog.color.copy(colours.primary).multiplyScalar(0.16).lerp(tmp.copy(colours.secondary).multiplyScalar(0.12), 0.35);
      horizon.copy(colours.primary).multiplyScalar(0.32).lerp(tmp.copy(colours.secondary).multiplyScalar(0.2), 0.3);
    } else {
      fog.color.copy(colours.night).multiplyScalar(0.05).lerp(tmp.setRGB(0.02, 0.012, 0.03), 0.5);
      horizon.copy(colours.night).multiplyScalar(0.1).lerp(tmp.setRGB(0.05, 0.02, 0.06), 0.4);
    }
    (U.fogColor.value as Color).copy(fog.color);
    (U.horizon.value as Color).copy(horizon);
    // the car takes the city's light
    (car.u.env.value as Color).copy(colours.primary).multiplyScalar(0.18).lerp(tmp.copy(colours.secondary).multiplyScalar(0.18), look === "now" || look === "rain" ? 0.5 : 1);
    // what its paint reflects: the road's frame where it is, the lamps (the next one's place and the spacing of the few
    // round it), their shape and colour as the city draws them, the street's walls (eased from district to district)
    (car.u.origin.value as Vector3).copy(car.group.position);
    (car.u.right.value as Vector3).set(f.rx, 0, f.rz);
    (car.u.back.value as Vector3).set(-f.rz, 0, f.rx);
    const lk = upper(lampT, t);
    const la = route.lamps[Math.max(0, lk - 2)], lb = route.lamps[Math.min(route.lamps.length - 1, lk + 2)];
    const gap = la && lb && lb !== la ? Math.max(4, (lb.s - la.s) / (Math.min(route.lamps.length - 1, lk + 2) - Math.max(0, lk - 2))) : 30;
    (car.u.lamps.value as Vector4).set(route.lamps[lk] ? route.lamps[lk].s - s : 0, gap, 0, 0);
    (car.u.lampShape.value as Vector4).set(...lampShape(sec.district, f.y > 1.2));
    const lampHex = look === "synth" ? colours.secondary : look === "lines" || !["outskirts", "waterfront", "strip"].includes(sec.district) ? tmp.set("#d6ecff") : sec.district === "strip" ? colours.accent : tmp.set("#ffb062");
    (car.u.lampCol.value as Color).copy(lampHex).multiplyScalar(2.4 * U.lampGain.value * (1 + 0.9 * U.swell.value));
    // (a tunnel's roof at once, never easing down through the car; everything at once after a seek)
    const walls = car.u.walls.value as Vector4, wt = WALLS[sec.district];
    const we = carT < 0 || Math.abs(t - carT) > 0.25 ? 1 : Math.min(1, dt * 2.5);
    carT = t;
    walls.set(walls.x + (wt[0] - walls.x) * we, walls.y + (wt[1] - walls.y) * we, wt[2], 0);
    // (the outlined looks' car keeps a soft glow by the song's energy: the kick is the lamps' now)
    car.u.under.value = outlined ? 0.25 + 0.45 * level : 0.22 + 0.5 * env("kick", t, 0.25) + U.sub.value * 1.5;
    // a drop's first moment: the lights punched up by 90 %, back within a quarter second
    let sinceDrop = 99;
    for (const d of dropStarts) if (t >= d) sinceDrop = Math.min(sinceDrop, t - d);
    punch.value = sinceDrop < 0.45 ? 0.9 * Math.exp(-sinceDrop / 0.1) : 0;
    frameNo.value = frameCount++ % 4096;
    if (outlined) {
      // the car's place (the blast's rings run out from it)
      (U.carPos.value as Vector3).copy(car.group.position);
      U.beat.value = bt.f;
      U.build.value = sec.fn === "build" ? Math.max(0, Math.min(1, (t - sec.start) / Math.max(1, sec.end - sec.start))) : 0;
      U.drop.value = sinceDrop < 5 ? Math.exp(-sinceDrop / 0.8) : 0;
      // the four meters: snapping up, falling back over a quarter second; the passage's level scales them
      const fall = Math.exp(-dt / 0.25), scale = 0.45 + 0.55 * level;
      const vn = vk >= 0 && t < voiceNotes[vk].t1 ? voiceNotes[vk] : null;
      // (the synth has none: each part has its own home there, music.ts)
      const target = look === "synth" ? [0, 0, 0, 0] : [
        Math.max(env("kick", t, 0.2), env("sub", t, 0.5)) * scale,
        Math.max(env("snare", t, 0.22), level * 0.3) * scale,
        env("hats", t, 0.12) * scale,
        vn ? 0.3 + 0.7 * vn.pitch : 0,
      ];
      for (let k = 0; k < 4; k++) meters[k] = Math.max(target[k], meters[k] * fall);
      (U.meters.value as Vector4).set(meters[0], meters[1], meters[2], meters[3]);
      // a drop's glow a little wider
      if (look === "synth") bloomNode.strength.value = bloomBase + 0.25 * (U.drop.value as number);
    }

    breathU.value = look === "synth" && !musicOff.has("breath") ? breathAt(band, t) : 0;
    // the fade: black before the song's first sound and after its last, up and down over the class's while
    if (params.get("fade") !== "0") {
      const { first, last } = route.sound, fin = FADE_IN[reading.energy.class], fout = FADE_OUT[reading.energy.class];
      // (the game opens on the city, and not out of the dark: its card stands over it before the song)
      fadeU.value = Math.min(game ? 1 : smoothstep01((t - first) / fin), 1 - smoothstep01((t - (last - fout)) / fout));
    }

    // (the game's: the city as bright as its power, the car, the traffic and the road's lines as they always are)
    if (game) {
      city.board?.(game.says(t));
      city.works?.ride(game.riding); city.works?.off(game.off);
      // (star power: the picture up to its full brightness, for as long as it lasts)
      const star = game.star(t);
      if (star !== shone) { if (!shone) dimOwn = dimAt; setDim(dimOwn + (Math.max(dimOwn, STARLIT) - dimOwn) * star); shone = star; }
      const l = game.lights(t, bloomKnee);
      cityU.value = l.city; U.stay.value = l.stay; bloomNode.threshold.value = l.knee;
      carUp.value = l.stay / (dimU.value as number);
      fadeU.value = (params.get("fade") !== "0" ? (fadeU.value as number) : 1) * game.picture;
    }

    // ---- the camera
    const cue = shotAt(route, t);
    // (the game cuts to none of the song's shots: it has one camera of its own, below)
    const kind: Shot = camHold ?? (game ? "chase" : cue.shot);
    // (a vista's camera: its cue's, or the camera menu's, a new crossing every 6 s; none to be found, the chase)
    let vista: VistaCam | null = null, vistaT = cue.t;
    if (kind === "vista") {
      if (camHold === "vista") {
        vistaT = Math.floor(t / 6) * 6;
        if (!heldVistas.has(vistaT)) heldVistas.set(vistaT, findVista(route, vistaXs, vistaT));
        vista = heldVistas.get(vistaT) ?? null;
      } else vista = cue.vista ?? null;
    }
    const shot: Shot = kind === "vista" && !vista ? "chase" : kind;
    let pos: Vector3, aim: Vector3, fov = 58;
    // (a hair of the kick in the camera's height; it was 5 cm a kick, a part of the "earthquake")
    const shake = look === "synth" ? 0 : kick * 0.012;
    switch (shot) {
      case "high": {
        // (a drop's opening: from low behind the car, pulling back and up as the city lights up round it)
        const drop = !camHold && isDropShot(cue), pull = drop ? smoothstep01((t - cue.t) / DROP_PULL) : 0;
        const back = drop ? DROP_FROM.back + (DROP_TO.back - DROP_FROM.back) * pull : 30, base = drop ? DROP_FROM.up + (DROP_TO.up - DROP_FROM.up) * pull : 15;
        const cs = dropCameraAt(s, back, drop ? cue.from : undefined);
        // (under a crossing deck or a skybridge between it and the car: it stood on Sandstorm's crossing at 37 s, 15 m up
        // where the deck spans the highway 12.5-15.5 m up, the car out of sight under it; no height over one sees the car,
        // so it goes down under the span's underside as it comes up, and back after it passes)
        let up = base;
        for (const sp of city.spans) {
          const gap = Math.max(sp.s - Math.max(s, cs), cs - sp.s, 0);
          if (gap > 60) continue;
          const room = sp.under - (frameAt(route, sp.s).y + 0.1) - 2.5;
          up = Math.min(up, base + (Math.max(3, room) - base) * (1 - smoothstep01(gap / 60)));
        }
        pos = point(cs, -1, up + shake); aim = point(Math.max(s, cs) + 38, 0, drop ? 4 : 1); fov = drop ? 64 : 55; break;
      }
      case "low": pos = point(s + LOW_AHEAD, CAR_LANE + 3.0, 0.55); aim = point(s - 0.6, CAR_LANE, 0.75); fov = 52; break;
      case "front": pos = point(s + 9.5, CAR_LANE - 0.4, 1.3); aim = point(s, CAR_LANE, 0.75); fov = 46; break;
      // high behind the car over the road's middle, looking ahead and down past it about 38 degrees, the car small in the
      // picture's lower third and the city's streets and towers round it (the grid plan's G5; it was straight down on
      // the car, the owner on 2026-12-18: "the top down view is definitely the worst looking view, because we can't see
      // hardly any of the city"). Over or under anything spanning the road it would meet (a skybridge, the bridge's
      // towers' beams), whichever is nearer, eased in over 80 m. (Never in a tunnel's block: route.ts's TUNNEL_BARRED.)
      case "aerial": {
        const cs = s - AERIAL_BACK;
        let up = AERIAL_UP, most = 0;
        for (const sp of city.spans) {
          const d = Math.abs(sp.s - cs);
          if (d > 90) continue;
          const y0 = frameAt(route, sp.s).y, lo = sp.under - y0 - 5, hi = sp.over - y0 + 5;
          if (AERIAL_UP <= lo || AERIAL_UP >= hi) continue;
          const w = 1 - smoothstep01((d - 12) / 78);
          if (w <= most) continue;
          most = w;
          const to = hi - AERIAL_UP <= AERIAL_UP - lo || lo < 30 ? hi : lo;
          up = AERIAL_UP + (to - AERIAL_UP) * w;
        }
        pos = point(cs, 0, up + shake); aim = point(s + AERIAL_AIM, CAR_LANE, 0); fov = 50; break;
      }
      // out along a cross street, looking across the road and on down the street the other side as the car crosses it,
      // easing in toward the road (vista.ts)
      case "vista": {
        const v = vista!, k = Math.max(0, t - vistaT) * VISTA_PUSH;
        pos = new Vector3(v.cam[0] + v.push[0] * k, v.cam[1], v.cam[2] + v.push[1] * k);
        aim = new Vector3(v.aim[0], v.aim[1], v.aim[2]); fov = 40; break;
      }
      case "flyby": {
        const anchor = sAt(route, (camHold ? Math.floor(t / 6) * 6 : cue.t) + FLYBY_LEAD);
        pos = point(anchor, CAR_LANE + 4.6, 1.1); aim = point(s, CAR_LANE, 0.7); fov = 42; break;
      }
      // the opening (route.ts OPEN_..): planted low across the road, the car coming out of the dark toward it, passing
      // and running on down the road (held from the camera menu: a new one every 12 s, passed 7 s in)
      case "open": {
        const plant = !camHold && cue.plant !== undefined ? cue.plant : sAt(route, Math.floor(t / 12) * 12 + OPEN_PASS * 12);
        // (the lens tight on the car while it is far, widening to the wide as it passes)
        pos = point(plant, sectionAt(route, plant).district === "outskirts" ? OPEN_LAT : OPEN_LAT_CITY, OPEN_UP); aim = point(s, CAR_LANE, 1.6); fov = 26 + 24 * smoothstep01(1 - (plant - s) / 140); break;
      }
      // the close (route.ts CLOSE_..): behind the car at its speed, letting it go as it slows to a stop, then craning up
      // while the car drives on toward the horizon, its look after the car, easing off 260 m on: round a bend it still
      // looks where the car went (held from the menu: a new one every 12 s)
      case "close": {
        const held = !!camHold || cue.plant === undefined;
        const t0 = held ? Math.floor(t / 12) * 12 : cue.t, end = held ? t0 + 12 : Math.max(route.sound.last, t0 + 4);
        const slow = closeSlow(end - t0), run = !held && cue.run !== undefined ? cue.run : (vAt(route, t0) * slow) / 2;
        const u = Math.min(1, (t - t0) / slow), at = sAt(route, t0) - CLOSE_BACK + run * u * (2 - u);
        const k = smoothstep01((t - t0 - slow * 0.8) / (end - t0 - slow * 0.8));
        pos = point(at, CAR_LANE * 0.6, 2.2 + u + CLOSE_RISE * k);
        aim = point(at + Math.max(25, 260 * (1 - Math.exp(-Math.max(0, s - at) / 260))), CAR_LANE, 1.2); fov = 52 - 4 * k; break;
      }
      // (lower and closer than it was, the lens widening with the speed: the road's lines and the lamps rush past)
      default: pos = point(s - 8.5, CAR_LANE * 0.6, 2.2 + shake); aim = point(s + 14, CAR_LANE, 1.0); fov = Math.max(58, Math.min(74, 54 + v * 0.26));
    }
    // the game's own camera, unless another is held from the menu: behind the car and over the road, following half of
    // where it steers, down under a tunnel's roof (game-page.ts)
    const play = game && !camHold ? game.camera(route, s, v, t, jump) : null;
    if (play) { pos = point(s - play.back, play.lat, play.up); aim = point(s + play.ahead, play.lat, 1); fov = play.fov; }
    // (a check of the freeway's structure, only by `?cam=side`: on the ground off the road's right, looking back at the
    // car and the deck it stands on)
    if ((kind as string) === "side") { pos = point(s + 34, 52, 0); pos.y = 4; aim = point(s - 6, 0, -3); fov = 55; }
    // (and of the landmarks, by `?cam=over`: high behind the car, looking down the road ahead)
    if ((kind as string) === "over") { pos = point(s - 160, 0, 150); aim = point(s + 260, 0, 0); fov = 60; }
    // (and of a lot or a shore beside the car's place, by `?cam=spot&spot=<lat>,<back>,<up>`: from over the road `back`
    // metres behind and `up` high, looking at the ground `lat` metres across at the car's place)
    // (and of the city grid's cross streets, by `?cam=down&down=<s>,<side>,<up>`: on the road's pavement at `s`, `up` high,
    // looking straight out down the cross street there on side -1 or 1, wherever the car is)
    if ((kind as string) === "down") { const [ds, side, up] = (params.get("down") ?? "0,1,6").split(",").map(Number); pos = point(ds, side * 13, up); aim = point(ds, side * 500, up * 0.25); fov = 60; }
    // (and of a place in the world, by `?cam=at&at=<x>,<z>,<up>,<back>,<deg>`: `back` m from (x, z) at `deg` round from
    // +x, `up` high, looking at it from 2 m over the ground: the city grid's blocks, wherever the car is)
    if ((kind as string) === "at") { const [ax, az, up, bk, deg, ay = 2] = (params.get("at") ?? "0,0,40,80,0").split(",").map(Number); const a = (deg * Math.PI) / 180; pos = new Vector3(ax + bk * Math.cos(a), up, az + bk * Math.sin(a)); aim = new Vector3(ax, ay, az); fov = 55; }
    if ((kind as string) === "spot") { const [la, bk, up] = (params.get("spot") ?? "30,40,25").split(",").map(Number); pos = point(s - bk, la * 0.25, up); aim = point(s, la, -2); fov = 55; }
    if (outlined) {
      // a kick pushes in a touch, a drop throws the lens wide, a build and a drop shake it; the chase leans in the bends
      // a kick pushes in a hair, a drop throws the lens wide; a drop's first beat one knock of the camera, damped within
      // a quarter second, and never a shake that runs on (the owner on 2026-12-17 of the builds' 8-10 Hz shake: "it just
      // looks like an earthquake"); a slow drift of a few centimetres, a camera car's
      fov += (look === "synth" ? 0 : -kick * 0.8) + (U.drop.value as number) * (play ? 2 : 6);
      const knock = sinceDrop < 0.4 ? 0.05 * Math.exp(-sinceDrop / 0.1) * Math.cos(sinceDrop * 38) : 0;
      pos.y += knock + Math.sin(t * 0.53 + 1) * 0.03;
      pos.x += Math.sin(t * 0.71) * 0.04;
    }
    camera.position.copy(pos);
    camera.lookAt(aim);
    if (outlined && shot === "chase" && !play) {
      const ahead2 = frameAt(route, s + 6), behind2 = frameAt(route, s - 6);
      camera.rotateZ(Math.max(-0.07, Math.min(0.07, -(ahead2.heading - behind2.heading) / 12 * v * 0.35)));
    }
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    ridge?.position.set(camera.position.x, 0, camera.position.z);
    // the road's vanishing point on the picture, and the speed blur by the speed and the shot
    if (look === "synth") {
      const far = point(s + 300, play ? play.lat : CAR_LANE, 1).project(camera);
      (vp.value as Vector2).set(far.z < 1 ? far.x * 0.5 + 0.5 : 0.5, far.z < 1 ? 0.5 - far.y * 0.5 : 0.5);
      const byShot = shot === "aerial" || shot === "vista" || shot === "open" || shot === "close" ? 0 : shot === "high" ? 0.4 : shot === "flyby" ? 0.6 : 1;
      speedBlur.value = (play ? 0.4 : byShot) * 0.035 * Math.max(0, Math.min(1, (v - 18) / 45));
    }
    // a dodge's call, on the road right behind the car
    if (game?.calling) {
      camera.updateMatrixWorld();
      const by = point(s - 4.2, steer.lat, 0).project(camera);
      // (in the slowest songs the lens is long and the road behind the car below the picture)
      game.place((by.x * 0.5 + 0.5) * canvas.clientWidth, Math.min((0.5 - by.y * 0.5) * canvas.clientHeight, canvas.clientHeight - Math.max(24, (game.moving.call === "star" ? 0.15 : 0.06) * Math.min(canvas.clientWidth, canvas.clientHeight))));
    }
    // the streaks after the camera, kept off its lens; none from straight above, a few from high up
    blast?.update(t, car.group.position, camera, renderer.domElement.height);
    // a crash: sparks off the car, and the song through a wall for a second (where it does not end the run)
    if (game) {
      const rumbles = game.dial.rumble && pads!.used;
      for (const hit of game.struck.splice(0)) {
        blast?.crash(t, hit.side);
        if (game.pace === 1) void sound?.hit(); else sound?.quiet();
        if (rumbles) { pads!.shake(...SHAKE.crash); shaken = t + KICK_AFTER_CRASH; }
      }
      // the cars passed right beside: their air, by what the song has there
      for (const a of game.aired.splice(0)) if (game.pace === 1) sound?.pass(a.cars, a.t, t, { spectrum: spectrum?.bars, lufs: song.map.loudness?.momentary_lufs[Math.round(a.t / song.map.loudness.hop_s)] }, game.dial.air);
      // the kick in the hands, lightly (again from the start where the song has gone back)
      if (shaken > t + 1) shaken = -Infinity;
      if (rumbles && running() && game.pace === 1) {
        const k = upper(hitTimes.kick, t) - 1, at = k < 0 ? -Infinity : hitTimes.kick[k];
        if (at > kicked && t - at < 0.1 && at - shaken >= KICK_APART) { pads!.shake(...SHAKE.kick(Math.min(1, route.hits.kick[k][1]))); shaken = at; }
        kicked = at;
      }
    }
    if (streaks) {
      const more = Math.min(1, (U.build.value as number) * 1.2 + (U.drop.value as number));
      // (the way the camera looks along the road: the front, low and flyby shots look back at the car)
      const back = (aim.x - pos.x) * f.fx + (aim.z - pos.z) * f.fz < 0;
      streaks.update(route, s, v, 0.3 + 0.7 * level + (U.build.value as number) * 1.5 + (U.drop.value as number) * 2, camera.position, more, back);
      const byShot = shot === "aerial" ? 0 : shot === "high" || shot === "close" ? 0.3 : shot === "vista" || shot === "open" ? 0.5 : 1;
      streaks.gain.value = byShot * (look === "synth" ? 0.6 : 0.7) * Math.min(1, v / 20) * Math.min(1.4, 0.35 + 0.65 * level + (U.build.value as number) * 0.6 + (U.drop.value as number));
    }
    // the mirror at the road's height under the camera
    city.mirror.position.y = frameAt(route, s).y + 0.1;
    U.planeY.value = city.mirror.position.y;

    // (the game's own camera never looks back: cars gone by are out of its sight within two and a half seconds; one held
    // from the menu may, and sees them 350 m)
    if (city.traffic.game) city.traffic.game.back = play ? 2.5 : 350 / gainV(v);
    const cars = city.traffic.update(t, camera.position, fog.density);
    streetCars?.update(t, camera);
    people?.update(t, camera);
    movers?.update(t, camera);
    skyLife?.update(t, camera, fog.density, { beacon: U.beacon.value as number, tm: U.tm.value as number, beat: Math.exp(-bt.f * 3), power: U.power.value as number, thump: U.thump.value as number, beats: (U.tm.value as number) / band.beat, beatS: band.beat, t });
    steam?.update(look === "synth" ? (U.flow.value as number) : t, camera);
    city.rings(camera.position);
    return { s, v, sec, bar, beat: bt, kind: play ? "game" : shot, cue, cars };
  }

  // ---- the loop
  const draw = () => post.render();
  // a frame drawn outside the page's loop (the warm-up below, a seek, the bench): three's frame moved on first. three
  // draws the scene pass (and the bloom's) at most once a frame, and its frame moves on only at the screen's refresh: a
  // second draw before then drew only the picture's last step, so the warm-up built the first camera's pipelines and
  // not the others', and the bench timed many frames that drew no city at all (2026-12-17: a row's frames came out at
  // 0.2 ms of page work and one draw, beside 2.5 ms and 400-600 draws)
  const nodeFrame = (renderer as N)._nodes.nodeFrame as { update(): void; frameId: number };
  const drawNow = () => { nodeFrame.update(); (renderer as N).info.frame = nodeFrame.frameId; post.render(); };
  // everything the city holds made ready before the song starts and not the first time it comes into view (Sandstorm
  // hitched 107 ms in a drop). (Until 2026-12-19 by 57 frames of Sandstorm, three to a section, the first of them
  // building nearly every pipeline on the spot: 5.9 s, 1.8 s of it with every page of the browser standing still)
  {
    info.textContent = `preparing the city (${route.sections.length} districts)...`;
    const device = (renderer as N).backend.device as GPUDevice;
    const held = camHold;
    // (the canvas hidden meanwhile, shown again with the loop's first frame: these frames went to the screen, a run
    // through the song before it started each time one loaded, the owner on 2026-12-18)
    canvas.style.visibility = "hidden";
    if (game) $("gamehud").style.visibility = "hidden";
    const compile = () => (scenePass as unknown as { compileAsync(r: unknown): Promise<void> }).compileAsync(renderer);
    const back = framesOrTimer(window);
    try {
      // the pipelines first, as the concert's show has them (src/main.ts: the precompile): made on the graphics
      // process's other threads, where a draw makes them on the one that draws every page of the browser. One thing of
      // each kind (a material on a shape of geometry), wherever in the city it stands; and not what mirrors the city,
      // whose own draw of it three makes on the spot: everything in the mirror is of the same kinds
      if (params.get("precompile") !== "0") {
        frame(now());
        const was: [Object3D, boolean, boolean, number][] = [], kinds = new Set<string>(), mirrors = new Set(city.reflective);
        scene.traverse((o) => {
          const m = o as Mesh & { count?: number; isInstancedMesh?: boolean };
          was.push([o, o.visible, o.frustumCulled, o.layers.mask]);
          o.visible = true;
          if (!m.material || !m.geometry) return;
          const g = m.geometry, of = Object.keys(g.attributes).sort().map((k) => `${k}${g.attributes[k].itemSize}`).join();
          const kind = `${(Array.isArray(m.material) ? m.material : [m.material]).map((x) => x.uuid).join()}|${of}|${g.index ? 1 : 0}|${m.isInstancedMesh ? Math.min(m.count ?? 0, 1001) : "-"}`;
          o.visible = !kinds.has(kind) && !mirrors.has(o);
          kinds.add(kind);
          o.frustumCulled = false; o.layers.enable(0);
        });
        const done = compile();
        for (const [o, v, c, l] of was) { o.visible = v; o.frustumCulled = c; o.layers.mask = l; }
        await done;
        mark("compiled");
      }
      // then the things themselves put on the card: a frame from high up over each section's middle, which sees the most
      // of it, and the place the drive comes up at, from each of the three
      // (come up in the middle of a song, what is behind is left: a seek back there puts it on as it comes into view)
      const draws: [number, Shot][] = [...route.sections.filter((sec) => sec.end > now()).map((sec): [number, Shot] => [(Math.max(0, sec.start) + sec.end) / 2, "aerial"]), ...(["aerial", "low", "chase"] as Shot[]).map((c): [number, Shot] => [now(), c])];
      for (const [t, c] of draws) {
        camHold = c; frame(t); drawNow();
        await device.queue.onSubmittedWorkDone();
        await breathe();
      }
    } finally { back(); }
    camHold = held;
    lastT = -1;
  }
  mark("warm");
  let frames = 0, fpsAt = performance.now(), fps = 0;
  // (when each of the last second's frames was drawn, for the player's debug line)
  const drawnAt: number[] = [];
  const loopState = { last: null as ReturnType<typeof frame> | null };
  let benching = false;
  // under the player: fewer frames where it asks (an import running, this drive fading out), none of a paused drive once
  // its picture has settled (pace.ts), and a note's picture read off the frame just drawn
  const rest = new Rest();
  let lastDrawn = 0, touchSeen = -1;
  const captures: { width: number; done: (url: string | null) => void }[] = [];
  /** what the player covers of the page: the game's counts and cards are kept clear of it */
  let covered = "";
  const clear = () => {
    const c = host?.cover?.();
    if (!c) return;
    const says = `${c.top} ${c.right} ${c.bottom} ${c.left}`;
    if (says === covered) return;
    covered = says;
    for (const side of ["top", "right", "bottom", "left"] as const) document.documentElement.style.setProperty(`--over-${side}`, `${Math.round(c[side])}px`);
  };
  let ran = false;
  const due = (h: RigHost): boolean => {
    const at = performance.now();
    if (!frameDue(at, lastDrawn, h.fps?.() ?? 0)) return false;
    const touch = pokes + (h.touched?.() ?? 0), touched = touch !== touchSeen;
    touchSeen = touch;
    if (!rest.draws(h.clock(), touched || captures.length > 0 || !!game?.winding)) return false;
    lastDrawn = at;
    return true;
  };
  const snap = () => {
    while (captures.length) {
      const { width, done } = captures.shift()!;
      try {
        const small = document.createElement("canvas");
        small.width = width; small.height = Math.max(1, Math.round((width * canvas.height) / Math.max(1, canvas.width)));
        small.getContext("2d")!.drawImage(canvas, 0, 0, small.width, small.height);
        done(small.toDataURL("image/jpeg", 0.82));
      } catch (e) { console.warn("[capture]", e); done(null); }
    }
  };
  renderer.setAnimationLoop(() => {
    if (benching) return;
    if (game) { clear(); padded(); }
    if (host && !due(host)) return;
    if (playing && now() >= duration) { play(false); free = duration; }
    if (game && sound) {
      moved();
      if (running() && game.pace <= 0) play(false);
      const on = running();
      // (the player starts and stops the song without a word to this page)
      if (seat && on !== ran) { if (on) sound.wake(); else sound.quiet(); }
      if (seat && !seat.volume()) sound.quiet();
      ran = on;
      wakeful(on);
      tape(on ? game.pace : 1);
    }
    const t = now();
    const st = frame(t);
    loopState.last = st;
    draw();
    snap();
    if (canvas.style.visibility) { canvas.style.visibility = ""; if (game) $("gamehud").style.visibility = ""; }
    if (host) {
      const at = performance.now();
      drawnAt.push(at);
      while (at - drawnAt[0] > 1000) drawnAt.shift();
      return;
    }
    if (document.activeElement !== seek) seek.value = String(Math.min(1, t / duration));
    frames++;
    if (performance.now() - fpsAt > 1000) { fps = frames; frames = 0; fpsAt = performance.now(); }
    if ((frames & 7) === 0) {
      const mm = Math.floor(t / 60), ss = (t % 60).toFixed(1).padStart(4, "0");
      info.innerHTML = `<b>${(title ?? track).replace(/</g, "&lt;")}</b> &nbsp; ${mm}:${ss} &nbsp; bar ${st.bar + 1} &nbsp; ${st.sec.fn} → <b>${st.sec.district}</b> (${st.sec.music}${st.sec.ret ? ` again` : ""}) &nbsp; ${(st.v * 3.6).toFixed(0)} km/h &nbsp; shot ${st.kind}${camHold ? " (held)" : ""} &nbsp; ${fps} fps &nbsp; <span class="dim">class ${reading.energy.class}, seed ${song.seed}, ${city.stats.buildings} boxes, ${city.stats.kit} kit buildings (${(city.stats.kitPieces / 1000).toFixed(0)}k pieces), ${city.stats.freeway ? `freeway ${city.stats.freeway.pylons} pylons, ${city.stats.freeway.gantries} gantries, ${city.stats.freeway.exits} exits, ${city.stats.freeway.crossings} crossings, ${city.stats.freeway.skybridges} skybridges, ` : ""}${city.stats.landmarks ? `landmarks: tower ${city.stats.landmarks.tower}, stadium ${city.stats.landmarks.stadium}, bridge ${city.stats.landmarks.bridge}, ` : ""}${city.stats.signs} signs, ${route.lamps.length} lamps, built in ${built.toFixed(0)} ms</span>`;
    }
  });
  if (!host) seekTo(free);
  let rated: Promise<void> = Promise.resolve();
  if (game) {
    game.restart = () => { seekTo(0); if (!running()) play(true); };
    game.home = () => { if (running()) play(false); seekTo(0); };
    game.go = () => { sound?.wake(); if (game.finished) game.restart!(); else if (!running()) play(true); };
    game.changed = () => { pokes++; seat?.changed(); };
    game.sized = size;
    if (seat) { game.next = () => seat.next(); game.skip = () => seat.skip(); }
    game.pad = () => (pads!.here ? pads!.names : null);
    void game.known();
    // (under the player once the game has faded in: planning a level holds the page's thread)
    const calm = seat ? new Promise<void>((r) => setTimeout(r, 1500)) : Promise.resolve();
    rated = calm.then(() => game.rate());
    // (a level in the address gives way to the one chosen since)
    game.levelled = () => { if (!params.has("level")) return; params.delete("level"); history.replaceState(null, "", `?${params}`); };
  }

  /** The picture at time t (the page's own time by default), written to rig/spike/<name>.png by the dev server. The
   *  canvas gives the frame it last showed, not one drawn just before: so the page's clock is moved to t (paused) and
   *  the page's own loop shows that frame before it is read. */
  async function shot(name: string, t?: number): Promise<number> {
    if (t !== undefined) { if (playing) play(false); seekTo(t); }
    for (let k = 0; k < 3; k++) await new Promise((r) => requestAnimationFrame(r));
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
    if (blob) await fetch(`/spike/shot?name=${encodeURIComponent(name)}`, { method: "POST", body: blob });
    return blob?.size ?? 0;
  }
  // the export (src/export.ts; scripts/export.mjs drives it, as it does the concert's page): what the pictures read first
  // (the cover, the far city's equalizer, the fonts), then every frame of the song on the export's own clock, encoded
  // here and sent to the script as it comes
  // (and the game's card, which has every level's difficulty)
  const exportReady = Promise.allSettled([coverLoaded, spectrumReady, document.fonts?.ready, rated]).then(() => undefined);
  const songWindow = { start: 0, end: duration }, songParts: Uint8Array[] = [];
  /** (`presses`: a run of the game's, driven again: game-film.ts) */
  async function exportShow(o: ExportOptions & { fps?: number; from?: number; to?: number; presses?: Presses } = {}) {
    const sink = window as unknown as { __exportChunks?: ExportSink["chunks"]; __exportProgress?: ExportSink["progress"] };
    if (typeof sink.__exportChunks !== "function") throw new Error("no sink for the stream: the export runs from scripts/export.mjs");
    if (benching) throw new Error("an export is running already");
    await exportReady;
    // (a run whose lights go out is over with them, and its film a little after)
    const film = game && o.presses ? await import("./game-film.ts") : null, till = film ? film.filmEnd(duration, game!.plan.end, film.heardIn(route, game!.plan, o.presses!, game!.dial.thick, game!.dial.change).out) : songWindow.end;
    const clock = exportClock({ ...songWindow, end: till }, o.fps ?? 60, { from: o.from, to: o.to });
    // (the equalizer up from the first frame: on the page it rises by the wall clock once it is worked out)
    if (spectrum) spectrum.since = -Infinity;
    camHold = camAsk;
    benching = true;
    canvas.style.visibility = "";
    // (nothing carried over from the warm-up's frames: what eases starts where it would be; the same grain every time)
    lastT = -1; carT = -1; frameCount = 0;
    if (game && film && o.presses) {
      const over = new film.Film(canvas.width, canvas.height), { presses } = o;
      let k = 0, wall = 0, song = 0;
      const to = (t: number) => {
        for (; k < presses.length && presses[k][0] <= t; k++) game.key({ code: presses[k][1] < 0 ? "ArrowLeft" : "ArrowRight", ctrlKey: false, metaKey: false, altKey: false }, presses[k][0], true);
      };
      // (the film at `t`: its lights out, the song winds down like a tape, and the road with it; and the film may outlast the file)
      const at = (t: number) => { wall = t * 1000; const pace = game.pace; song = Math.min(duration, pace < 1 ? song + pace / clock.fps : t); to(song); };
      playing = true;
      game.wall = () => wall;
      game.seek();
      // (a part of it: driven there first, unseen)
      for (let i = 0; i / clock.fps < clock.start; i++) { at(i / clock.fps); game.step(song, true); if (!i) game.filmed(); }
      // (what it hit on the way there threw its sparks there)
      game.struck.length = game.aired.length = 0;
      try {
        return await encodeShow(over.canvas, clock, (t) => {
          at(t);
          loopState.last = frame(song);
          game.filmed();
          drawNow();
          const el = $("gamecall");
          return over.draw(canvas, { now: wall, ...game.moving, x: parseFloat(el.style.left) / Math.max(1, canvas.clientWidth), y: parseFloat(el.style.top) / Math.max(1, canvas.clientHeight) });
        }, { chunks: sink.__exportChunks, progress: sink.__exportProgress }, o);
      } finally { benching = false; playing = false; }
    }
    try {
      return await encodeShow(canvas, clock, (t) => { loopState.last = frame(t); drawNow(); }, { chunks: sink.__exportChunks, progress: sink.__exportProgress }, o);
    } finally { benching = false; }
  }
  (window as unknown as { __drive: unknown }).__drive = {
    /** for scripts/export.mjs, as the concert page's `__rig` has them */
    sheet: "night drive", exportShow,
    /** The sound of a run of the game's (game-film.ts): the song's WAV file handed in by `songIn`, a piece at a time (base64),
     *  and the mix's back the same way through `__exportAudio`. */
    songIn: (piece: string) => { songParts.push(Uint8Array.from(atob(piece), (c) => c.charCodeAt(0))); },
    mixRun: async (presses: Presses) => {
      await exportReady;
      const { heardIn, mixOf, wavFile } = await import("./game-film.ts"), { wavOf, samplesOf } = await import("./game-sound.ts");
      const all = new Uint8Array(songParts.reduce((a, p) => a + p.length, 0));
      songParts.splice(0).reduce((at, p) => { all.set(p, at); return at + p.length; }, 0);
      const head = wavOf(all.buffer.slice(0, 8192));
      if (!game || !head) throw new Error(game ? "the song is no 16-bit WAV file" : "no game on this page");
      const song = { rate: head.rate, channels: samplesOf(head, all.buffer.slice(head.data, Math.min(all.length, head.data + head.bytes))) };
      const L = (raw as { loudness?: { hop_s: number; momentary_lufs: (number | null)[] } }).loudness, heard = heardIn(route, game.plan, presses, game.dial.thick, game.dial.change);
      const mixed = await mixOf(song, heard, { spectrum: spectrum?.bars, lufs: (t) => L?.momentary_lufs[Math.round(t / L.hop_s)], share: game.dial.air }), file = wavFile(mixed);
      const send = (window as unknown as { __exportAudio: (b64: string) => Promise<unknown> }).__exportAudio;
      for (let i = 0; i < file.length; i += 3 << 20) { let s = ""; const part = file.subarray(i, i + (3 << 20)); for (let k = 0; k < part.length; k += 32768) s += String.fromCharCode(...part.subarray(k, k + 32768)); await send(btoa(s)); }
      return { airs: heard.airs.length, hits: heard.hits, out: heard.out, peak: mixed.peak, down: mixed.down, bytes: file.length };
    },
    exportReady: async (fps = 60) => { await exportReady; const c = exportClock(songWindow, fps); return { start: c.start, end: c.end, frames: c.frames, fps, width: canvas.width, height: canvas.height }; },
    route, reading, seed: song.seed, game, city: city.stats, built, scene, camera, carU: car.u,
    lifeParts: { streetCars, people, movers, skyLife, steam },
    spectrumReady, eq: () => ({ on: U.eqOn.value as number, bars: Array.from({ length: EQ_BANDS }, (_, b) => (U.eq.image.data as Uint8Array)[b * 4]) }),
    life: () => ({ cars: streetCars?.stats ?? null, people: people ? { ...people.stats, ...peoplePlan!.stats, ms: Math.round(peoplePlan!.ms) } : null, movers: movers?.stats ?? null, sky: skyLife?.stats ?? null, steam: steam?.stats ?? null }),
    seek: (t: number) => { seekTo(t); loopState.last = frame(t); drawNow(); },
    play: (on = true) => play(on),
    dim: (d: number) => setDim(d),
    cam: (c: Shot | null) => { camHold = c; },
    shot,
    /** Frames as the page plays them, one after another at `dt` apart from t0 (after `pre` frames leading in), each n of
     *  them written to rig/spike/<prefix>-<k>.png: for what keeps a history from frame to frame (the calm mirror), and for measuring flicker. */
    steps: async (prefix: string, t0: number, n: number, dt = 1 / 60, pre = 30) => {
      if (playing) play(false);
      const blobs: Promise<Blob | null>[] = [];
      for (let k = -pre; k < n; k++) {
        seekTo(t0 + k * dt);
        await new Promise((r) => requestAnimationFrame(r));
        if (k >= 0) blobs.push(new Promise((r) => canvas.toBlob(r, "image/png")));
      }
      let bytes = 0;
      for (let k = 0; k < blobs.length; k++) {
        const b = await blobs[k];
        if (b) { await fetch(`/spike/shot?name=${encodeURIComponent(`${prefix}-${k}`)}`, { method: "POST", body: b }); bytes += b.size; }
      }
      return bytes;
    },
    state: () => ({ t: now(), playing, ...(loopState.last ? { s: loopState.last.s, v: loopState.last.v, fn: loopState.last.sec.fn, district: loopState.last.sec.district, shot: loopState.last.kind, bar: loopState.last.bar, cars: loopState.last.cars } : {}), fps }),
    /** Draw frames from t on for `ms` milliseconds, the page's own loop paused (the GPU's clock ramps up meanwhile). */
    warm: async (t: number, ms = 8000) => {
      benching = true;
      const device = (renderer as N).backend.device as GPUDevice;
      const a = performance.now();
      let k = 0;
      try { while (performance.now() - a < ms) { frame(t + (k++ % 600) / 60); drawNow(); await device.queue.onSubmittedWorkDone(); } } finally { benching = false; }
      return k;
    },
    /** `n` frames from t on, drawn one at a time with the page's loop paused, each timed from the start of its work to
     *  the GPU's finish (the CPU's part included: an upper bound on the frame's cost); median, p95 and worst (ms). (three's
     *  timestamp queries report only part of a frame's passes here, so the page shows no GPU time of its own.) */
    frameMs: async (t: number, n = 30) => {
      benching = true;
      const device = (renderer as N).backend.device as GPUDevice;
      const wallMs: number[] = [], pageMs: number[] = [];
      let draws = 0, steady = 0;
      // the slowest frame's two halves: the page's own work to the draw's return (its JS, the collector, a pipeline
      // built on the spot) and the wait after it for the GPU to finish
      let worst = { at: -1, cpu: 0, wait: 0 };
      try {
        // (the frame's draws counted over all its passes: three resets its count at every render by itself)
        const info = (renderer as N).info, auto = info.autoReset;
        info.autoReset = false;
        for (let k = 0; k < n; k++) {
          if (k === n - 1) info.reset();
          const a = performance.now();
          loopState.last = frame(t + k / 60); drawNow();
          const b = performance.now();
          await device.queue.onSubmittedWorkDone();
          const c = performance.now();
          wallMs.push(c - a); pageMs.push(b - a);
          if (c - a > worst.cpu + worst.wait) worst = { at: k, cpu: b - a, wait: c - b };
        }
        draws = info.render.drawCalls;
        info.autoReset = auto;
        // the steady pace: the same frames drawn as the page's loop draws them, each handed to the GPU without waiting
        // for the one before (the page works out its next frame while the GPU draws this one), the time for all of them
        // over their number. The frames timed one at a time above add the page's work, the GPU's and the wait for its
        // word that it is done: an upper bound (the owner on 2026-12-17, Sandstorm "rocksteady at 100 fps" at 3440 x
        // 1440 where they read 14.6 ms at 2560 x 1440)
        const s0 = performance.now();
        for (let k = 0; k < n; k++) { loopState.last = frame(t + k / 60); drawNow(); }
        await device.queue.onSubmittedWorkDone();
        steady = (performance.now() - s0) / n;
      } finally { benching = false; }
      const q = [...wallMs].sort((a, b) => a - b);
      // (the shot timed: the page's own loop draws its own time again as soon as this returns)
      const pq = [...pageMs].sort((a, b) => a - b);
      return { median: q[q.length >> 1], p95: q[Math.floor(q.length * 0.95)], worst: q[q.length - 1], page: pq[pq.length >> 1], draws, steady, shot: loopState.last?.kind ?? null, split: worst };
    },
  };
  if (!host) return;
  // what the player asks of a show that is up (src/player/main.ts: ShowHandle): its cameras, where it is, a picture
  (window as unknown as { __show: unknown }).__show = {
    // (the game has its own camera and no other)
    camera: (c: string | null) => { camHold = !game && c && (MENU_SHOTS as readonly string[]).includes(c) ? (c as Shot) : null; pokes++; },
    cameras: () => ({ house: game ? [] : [...MENU_SHOTS], band: [], held: camHold }),
    game: game ? {
      key: (e) => { sound?.wake(); moved(); const its = game.key(e, now(), running()); if (its) { pokes++; pads!.drop(); } return its; },
      set: (d) => { game.set(d); pokes++; },
      reset: () => { game.reset(); pokes++; },
      again: () => { sound?.wake(); game.restart?.(); },
      now: () => game.now(),
    } satisfies GameHandle : undefined,
    moment: (): Moment => {
      const t = now(), b = beatAt(route, t), at = b.i >= 0 ? route.beats[b.i] : null;
      return { t, bar: at ? at.bar : null, beat: at ? at.inBar + 1 : null, seed: song.seed, planner: game ? `night drive game, ${game.plan.level}` : "night drive", shot: { preset: camHold ?? loopState.last?.kind ?? shotAt(route, t).shot, note: null, held: !!camHold } };
    },
    capture: (width = 640): Promise<string | null> => new Promise((done) => captures.push({ width: Math.max(64, Math.min(1920, Math.round(width))), done })),
    pace: () => paceOf(drawnAt, performance.now()),
    shot: (name?: string) => { void shot(name ?? `drive-${track}-${now().toFixed(1)}`); },
  };
  // up: the first frame at the player's own time drawn here (a page that is not in front is offered no frames), its work
  // off the GPU's queue
  up = true;
  if (game) { clear(); game.seek(); $("gamehud").style.visibility = ""; }
  loopState.last = frame(now()); drawNow(); canvas.style.visibility = "";
  const queue = (renderer as N).backend.device?.queue as GPUQueue | undefined;
  await Promise.race([Promise.resolve(queue?.onSubmittedWorkDone()).catch(() => undefined), new Promise((r) => setTimeout(r, 3000))]);
  mark("up");
  host.ready({ track, start: 0, end: duration, seed: song.seed, label: game ? "night drive game" : "night drive" });
}
/** The cameras the player's menu offers, by their names here (its own words for them: src/player/views.ts). */
const MENU_SHOTS = ["chase", "high", "low", "front", "flyby", "aerial", "vista"] as const satisfies readonly Shot[];

start().catch((e) => { host?.failed(`the night drive failed to start: ${e instanceof Error ? e.message : String(e)}`); info.textContent = `failed: ${e instanceof Error ? e.stack ?? e.message : String(e)}`; console.error(e); });
