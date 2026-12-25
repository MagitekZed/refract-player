// The building kit's gallery (the world pass's phase 1, docs/DRIVE-WORLD-PLAN.md): forty buildings from the kit's
// rules along a boulevard, in the night drive's synth look, to judge their variety and their craft before they go
// into the drive: an orbit about any one of them (its label names its seed, style, shape and top), a drive-by at
// the drive's speeds, a high pass. `?style=glass|deco|mega|brut|flats|strip|ind|retro` one style, `&seed=` the street, `&cam=drive|high`,
// `&per=` buildings a side, `&res=1440&ui=0` for the bench (rig/scripts/bench-kit.mjs). `window.__kit` for the checks.

import { PerspectiveCamera, Scene, Vector3, Color, FogExp2, Matrix4, Quaternion, Mesh, PlaneGeometry, NeutralToneMapping } from "three";
import * as WEBGPU from "three/webgpu";
import { WebGPURenderer, PostProcessing, MeshBasicNodeMaterial } from "three/webgpu";
import { pass, uniform, vec3, float, mix, smoothstep, exp, max, abs, step, fract, floor, hash, fwidth, positionWorldDirection, positionWorld, screenUV, length, interleavedGradientNoise, screenCoordinate, vec2, Fn, luminance, renderOutput, vec4 } from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { building, typicalLot, type Building } from "./kit-build.ts";
import { kitUniforms, drawBuildings, WINDOWS, type Sited, type KitStats } from "./kit-draw.ts";
import { STYLES, type Style } from "./kit-pieces.ts";
/** The mixed street's styles, each as often as the others (the retro-futurist rarer). */
const MIX: Style[] = ["glass", "glass", "deco", "deco", "mega", "mega", "brut", "brut", "flats", "flats", "strip", "strip", "ind", "ind", "retro"];
import { stream } from "./route.ts";

type N = any;
const RenderPipeline: typeof PostProcessing = (WEBGPU as unknown as { RenderPipeline?: typeof PostProcessing }).RenderPipeline ?? PostProcessing;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** The boulevard: its half-width to the kerb, the pavement beyond. */
const ROAD = 10, WALK = 3;
/** The colours a street's buildings draw their lines in (three a street, by its seed) and their windows'. */
const HUES = ["#ff2fd0", "#33e4ff", "#9b5cff", "#ff8a33", "#ff3f7a", "#4dffb0", "#ffd23f", "#5f7bff"];

interface Lot { i: number; b: Building; at: Matrix4; centre: Vector3; col: Color; win: number; side: number }

/** The street: `per` lots a side, their styles mixed or one, their heights swelling toward the middle. */
function street(seed: number, ask: Style | "mixed", per: number): { lots: Lot[]; length: number } {
  const rnd = stream((seed * 2246822519) >>> 0 || 7);
  const hues = [...HUES].sort(() => rnd() - 0.5).slice(0, 3).map((h) => new Color(h));
  const lots: Lot[] = [];
  let length = 0;
  for (const side of [-1, 1]) {
    let x = 0;
    for (let i = 0; i < per; i++) {
      const style: Style = ask !== "mixed" ? ask : MIX[Math.min(MIX.length - 1, Math.floor(rnd() * MIX.length))];
      const mega = style === "mega";
      const swell = 0.7 + 0.6 * Math.sin((Math.PI * (i + 0.5)) / per);
      let w: number, d: number, h: number;
      if (style === "glass" || style === "deco" || mega) {
        w = mega ? 42 + rnd() * 30 : 24 + rnd() * 24; d = mega ? 30 + rnd() * 18 : 24 + rnd() * 18;
        h = (style === "glass" ? 50 + Math.pow(rnd(), 1.5) * 170 : style === "deco" ? 40 + rnd() * 120 : 30 + rnd() * 55) * swell;
      } else {
        const t = typicalLot(style, rnd);
        w = t.w * 1.1; d = t.d * 1.1; h = t.h * (style === "ind" || style === "strip" || style === "flats" ? 1 : swell);
      }
      const b = building({ w, d, h, seed: seed * 100 + lots.length, style });
      const cx = x + w / 2, cz = side * (ROAD + WALK + d / 2);
      const at = new Matrix4().compose(new Vector3(cx, 0, cz), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), side < 0 ? 0 : Math.PI), new Vector3(1, 1, 1));
      const col = hues[Math.floor(rnd() * hues.length)], win = Math.floor(rnd() * WINDOWS.length);
      lots.push({ i: lots.length, b, at, centre: new Vector3(cx, b.height / 2, cz), col, win, side });
      // a cross street every fourth lot, a gap of a few metres between the others
      x += w + ((i + 1) % 4 === 0 ? 18 : 3 + rnd() * 4);
    }
    length = Math.max(length, x);
  }
  return { lots, length };
}

async function main() {
  const params = new URLSearchParams(location.search);
  const bare = params.get("ui") === "0";
  if (bare) document.body.classList.add("bare");
  const info = $<HTMLDivElement>("info");
  const styleSel = $<HTMLSelectElement>("style"), seedIn = $<HTMLInputElement>("seed"), camSel = $<HTMLSelectElement>("cam");
  const speedIn = $<HTMLInputElement>("speed"), speedV = $<HTMLSpanElement>("speedv"), labelsOn = $<HTMLInputElement>("showLabels");
  const labelsEl = $<HTMLDivElement>("labels");
  const ask = params.get("style");
  styleSel.value = ask && (STYLES as string[]).includes(ask) ? ask : "mixed";
  seedIn.value = params.get("seed") ?? String(1 + Math.floor(Math.random() * 9999));
  camSel.value = ["orbit", "drive", "high"].includes(params.get("cam") ?? "") ? params.get("cam")! : "orbit";
  const per = Math.max(2, Math.min(200, Number(params.get("per") ?? 20) || 20));

  // ---- the renderer, the scene, the picture (the drive's synth look: its sky, its haze, its bloom and grade)
  const canvas = $<HTMLCanvasElement>("view");
  const fixed = params.get("res") === "1440" ? [2560, 1440] : null;
  const renderer = new WebGPURenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  await renderer.init();
  renderer.toneMapping = NeutralToneMapping;
  const camera = new PerspectiveCamera(58, 16 / 9, 0.5, 8000);
  const size = () => {
    const w = fixed ? fixed[0] : Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 1.5));
    const h = fixed ? fixed[1] : Math.round(canvas.clientHeight * Math.min(devicePixelRatio, 1.5));
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  size();
  addEventListener("resize", size);

  const U = kitUniforms();
  U.debug = params.get("debug") ?? undefined;
  const scene = new Scene();
  const horizon = new Color(0.15, 0.03, 0.11);
  (U.horizon.value as Color).copy(horizon);
  const skyH = uniform(horizon), skyZ = uniform(new Color(0.006, 0.001, 0.02));
  scene.backgroundNode = (() => {
    const d = positionWorldDirection as N;
    const up = max(d.y, 0);
    const cell = floor(d.x.mul(520).add(521)).add(floor(d.y.mul(520).add(521)).mul(1013)).add(floor(d.z.mul(520).add(521)).mul(7919));
    const stars = step(0.9986, hash(cell.add(77))).mul(smoothstep(0.06, 0.3, up)).mul(0.8);
    return mix(skyZ, skyH, exp(up.mul(-9)).add(exp(up.mul(-40)).mul(0.5))).add(vec3(stars));
  })();
  scene.fog = new FogExp2(horizon.clone().multiplyScalar(0.25), 0.0011);

  // the ground: the boulevard's asphalt and its lines, the pavements, a faint grid beyond (the synth's), all in the
  // street's first colour
  const lineCol = uniform(new Color("#ff2fd0"));
  const groundMat = new MeshBasicNodeMaterial();
  groundMat.colorNode = Fn(() => {
    const p = positionWorld as N;
    const az = abs(p.z);
    const aa = (x: N, half: number) => { const w = fwidth(x).add(1e-4); return float(1).sub(smoothstep(float(half).sub(w), float(half).add(w), x)); };
    const road = step(az, ROAD), walk = step(ROAD, az).mul(step(az, ROAD + WALK));
    const edge = aa(abs(az.sub(ROAD - 0.4)), 0.08).mul(road);
    const dash = aa(abs(az.sub(ROAD / 2)), 0.07).mul(step(fract(p.x.div(9)), 0.45)).mul(road);
    const kerb = aa(abs(az.sub(ROAD)), 0.06);
    const gx = abs(fract(p.x.div(10).add(0.5)).sub(0.5)).mul(10), gz = abs(fract(p.z.div(10).add(0.5)).sub(0.5)).mul(10);
    const grid = max(aa(gx, 0.05), aa(gz, 0.05)).mul(step(ROAD + WALK, az)).mul(0.18);
    const base = mix(vec3(0.002, 0.0015, 0.004), vec3(0.006, 0.005, 0.01), walk);
    return base.add(lineCol.mul(edge.mul(0.9).add(dash.mul(0.5)).add(kerb.mul(0.35)).add(grid)));
  })();
  const ground = new Mesh(new PlaneGeometry(60000, 60000), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.x = 2000;
  scene.add(ground);

  const post = new RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  const color = scenePass.getTextureNode() as N;
  const bloomNode = bloom(color, 0.9, 0.25, 0.45) as N;
  bloomNode.highPassFn = Fn(({ input, threshold }: { input: N; threshold: N }) => {
    const v = luminance(input.rgb);
    return input.mul(max(v.sub(threshold), 0).div(max(v, 1e-4)));
  });
  const vig = float(1).sub(smoothstep(0.35, 1.25, length((screenUV as N).sub(0.5).mul(vec2(1.6, 1.0))))) as N;
  post.outputColorTransform = false;
  let shown = renderOutput(color.add(bloomNode).mul(vig.mul(0.35).add(0.65))) as N;
  const c = shown.rgb as N;
  const sc = mix(c, c.mul(c).mul(float(3).sub(c.mul(2))), 0.2);
  shown = vec4(sc.add(vec3(0.006, 0.0015, 0.014).mul(float(1).sub(smoothstep(0, 0.08, luminance(sc))))), shown.a) as N;
  const frameNo = uniform(0);
  const grain = (interleavedGradientNoise((screenCoordinate as N).xy.add(frameNo.mul(5.588238))) as N).sub(0.5);
  post.outputNode = shown.add(vec3(grain.mul(2.4 / 255).mul(luminance(shown.rgb).add(0.35))));

  // ---- the street
  let lots: Lot[] = [], len = 0, stats: KitStats = { buildings: 0, pieces: 0, triangles: 0, draws: 0 }, built = 0;
  let group: ReturnType<typeof drawBuildings>["group"] | null = null;
  let focus = 0;
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.495;
  const labelEls: HTMLDivElement[] = [];
  function aimAt(i: number, jump = true) {
    focus = (i + lots.length) % Math.max(1, lots.length);
    const l = lots[focus];
    if (!l) return;
    // (from the boulevard, up the street a way and a little up: never inside the buildings across it)
    // (over the boulevard, never inside a lot: up the street a way and up above it, looking down at it three-quarters
    // on, the whole of it in the picture)
    const r = Math.max(60, l.b.height * 1.1);
    controls.target.copy(l.centre);
    if (jump) camera.position.set(l.centre.x + r * 0.55, Math.max(30, l.b.height * 0.9 + 15), -l.side * 7);
    labelEls.forEach((e, k) => e.classList.toggle("on", k === focus));
  }
  function make() {
    const seed = Math.max(0, Math.floor(Number(seedIn.value) || 0));
    const t0 = performance.now();
    const st = street(seed, styleSel.value as Style | "mixed", per);
    lots = st.lots; len = st.length;
    if (group) { scene.remove(group); group.traverse((o) => { const m = o as Mesh; if (m.geometry) m.geometry.dispose(); }); }
    const drawn = drawBuildings(lots.map((l): Sited => ({ b: l.b, at: l.at, col: l.col, win: l.win })), U);
    group = drawn.group; stats = drawn.stats;
    scene.add(group);
    (lineCol.value as Color).copy(lots[0]?.col ?? new Color("#ff2fd0"));
    built = performance.now() - t0;
    labelsEl.textContent = "";
    labelEls.length = 0;
    for (const l of lots) {
      const e = document.createElement("div");
      e.textContent = `#${l.i + 1} ${l.b.style} ${l.b.shape} ${l.b.top}`;
      e.title = `seed ${l.b.seed}: ${l.b.signature}, ${l.b.floors} floors, ${l.b.height.toFixed(0)} m, ${l.b.placements.length} pieces`;
      e.onclick = () => { camSel.value = "orbit"; aimAt(l.i); };
      labelsEl.appendChild(e);
      labelEls.push(e);
    }
    aimAt(Math.min(focus, lots.length - 1));
    const u = new URL(location.href);
    u.searchParams.set("seed", String(seed));
    if (styleSel.value === "mixed") u.searchParams.delete("style"); else u.searchParams.set("style", styleSel.value);
    history.replaceState(null, "", u);
  }
  styleSel.onchange = make;
  seedIn.onchange = make;
  $<HTMLButtonElement>("again").onclick = () => { seedIn.value = String(1 + Math.floor(Math.random() * 9999)); make(); };
  speedIn.oninput = () => { speedV.textContent = speedIn.value; };
  make();

  // ---- the cameras
  let travel = 0, last = performance.now();
  function place(dt: number) {
    const kind = camSel.value;
    controls.enabled = kind === "orbit";
    if (kind === "orbit") { controls.update(); camera.fov = 48; camera.updateProjectionMatrix(); return; }
    const v = (Number(speedIn.value) / 3.6) * (kind === "high" ? 0.25 : 1);
    travel = (travel + v * dt) % Math.max(1, len);
    if (kind === "drive") {
      camera.position.set(travel - 30, 2.3, 3.2);
      camera.lookAt(travel + 30, 2.6, 2.0);
      camera.fov = Math.min(74, 54 + v * 0.26);
    } else {
      camera.position.set(travel - 120, 140, 200);
      camera.lookAt(travel + 60, 20, 0);
      camera.fov = 55;
    }
    camera.updateProjectionMatrix();
  }
  addEventListener("keydown", (e) => {
    if ((e.target as HTMLElement).tagName === "INPUT" || (e.target as HTMLElement).tagName === "SELECT") return;
    if (e.key === "h" || e.key === "H") document.body.classList.toggle("bare");
    else if (e.key === "l" || e.key === "L") labelsOn.checked = !labelsOn.checked;
    else if (e.key === "c" || e.key === "C") { const o = ["orbit", "drive", "high"]; camSel.value = o[(o.indexOf(camSel.value) + 1) % 3]; if (camSel.value === "orbit") aimAt(focus); }
    else if (e.key === "]") { camSel.value = "orbit"; aimAt(focus + 1); }
    else if (e.key === "[") { camSel.value = "orbit"; aimAt(focus - 1); }
    else if (e.key === "s" || e.key === "S") void shot(`kit-${seedIn.value}-${Date.now() % 100000}`);
  });

  // ---- the loop
  const v3 = new Vector3();
  let frames = 0, fps = 0, fpsAt = performance.now(), benching = false;
  // (a frame timed outside the page's loop: three's frame moved on first, or its scene pass is drawn only once a screen
  // refresh and the frames after it time the picture's last step alone: as the drive page's drawNow, 2026-12-17)
  const nodeFrame = (renderer as unknown as { _nodes: { nodeFrame: { update(): void } } })._nodes.nodeFrame;
  function draw(now: number, fresh = false) {
    if (fresh) nodeFrame.update();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    U.time.value = now / 1000;
    frameNo.value = (frameNo.value as number + 1) % 4096;
    place(dt);
    post.render();
  }
  function labels() {
    const show = labelsOn.checked && camSel.value !== "drive" && !document.body.classList.contains("bare");
    labelsEl.style.display = show ? "" : "none";
    if (!show) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    lots.forEach((l, k) => {
      v3.set(l.centre.x, l.b.height + 6, l.centre.z).project(camera);
      const e = labelEls[k];
      const on = v3.z < 1 && Math.abs(v3.x) < 1.05 && Math.abs(v3.y) < 1.05;
      e.style.display = on ? "" : "none";
      if (on) { e.style.left = `${((v3.x + 1) / 2) * w}px`; e.style.top = `${((1 - v3.y) / 2) * h}px`; }
    });
  }
  renderer.setAnimationLoop(() => {
    if (benching) return;
    const now = performance.now();
    draw(now);
    labels();
    frames++;
    if (now - fpsAt > 1000) { fps = frames; frames = 0; fpsAt = now; }
    if ((frames & 7) === 0) {
      const l = lots[focus];
      info.innerHTML = `${camSel.value === "orbit" && l ? `<b>#${l.i + 1}</b> ${l.b.style}, ${l.b.shape}, ${l.b.segments} segment${l.b.segments > 1 ? "s" : ""}, top ${l.b.top}, ${l.b.pattern}, ${l.b.floors} floors, ${l.b.height.toFixed(0)} m, seed ${l.b.seed} &nbsp; ` : ""}<span class="dim">${stats.buildings} buildings, ${stats.pieces.toLocaleString()} pieces, ${(stats.triangles / 1e6).toFixed(2)} M triangles, ${stats.draws} draws, built in ${built.toFixed(0)} ms &nbsp; ${fps} fps</span>`;
    }
  });

  /** The picture now, written to rig/spike/<name>.png by the dev server. */
  async function shot(name: string): Promise<number> {
    for (let k = 0; k < 3; k++) await new Promise((r) => requestAnimationFrame(r));
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
    if (blob) await fetch(`/spike/shot?name=${encodeURIComponent(name)}`, { method: "POST", body: blob });
    return blob?.size ?? 0;
  }
  (window as unknown as { __kit: unknown }).__kit = {
    stats: () => stats, lots: () => lots.map((l) => ({ i: l.i, signature: l.b.signature, height: l.b.height, pieces: l.b.placements.length })),
    /** the camera: "orbit" on building i (`street`: from across the street at eye height, looking at its foot), or
     *  "drive" / "high" at `at` metres along the street */
    set: (o: { cam?: string; focus?: number; at?: number; az?: number; dist?: number; up?: number; street?: boolean }) => {
      if (o.cam) camSel.value = o.cam;
      if (o.focus !== undefined) aimAt(o.focus);
      if (o.street && camSel.value === "orbit") {
        const l = lots[focus];
        camera.position.set(l.centre.x + 9, 1.8, -l.side * 3.5);
        controls.target.set(l.centre.x - 1, 6.5, l.centre.z);
        controls.update();
      }
      if (o.at !== undefined) travel = o.at;
      if (camSel.value === "orbit" && o.az !== undefined) {
        const l = lots[focus], r = o.dist ?? Math.max(60, l.b.height * 0.9);
        camera.position.set(l.centre.x + Math.sin(o.az) * r, Math.max(6, o.up ?? l.b.height * 0.45), l.centre.z + Math.cos(o.az) * r * (l.side < 0 ? 1 : -1));
        controls.update();
      }
    },
    shot,
    /** n frames drawn one at a time, the page's loop paused, each from the start of its work to the GPU's finish (ms) */
    frameMs: async (n = 60) => {
      benching = true;
      const device = (renderer as N).backend.device as GPUDevice;
      const out: number[] = [];
      try {
        for (let k = 0; k < n; k++) { const a = performance.now(); draw(last + 1000 / 60, true); await device.queue.onSubmittedWorkDone(); out.push(performance.now() - a); }
      } finally { benching = false; }
      const q = [...out].sort((a, b) => a - b);
      return { median: q[q.length >> 1], p95: q[Math.floor(q.length * 0.95)], worst: q[q.length - 1] };
    },
    warm: async (ms = 6000) => {
      benching = true;
      const device = (renderer as N).backend.device as GPUDevice;
      const a = performance.now();
      let k = 0;
      try { while (performance.now() - a < ms) { draw(last + 1000 / 60, true); await device.queue.onSubmittedWorkDone(); k++; } } finally { benching = false; }
      return k;
    },
  };
}

void main().catch((e) => { const info = document.getElementById("info"); if (info) info.textContent = `error: ${(e as Error).message}`; console.error(e); });
