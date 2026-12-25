// The night drive's traffic gallery (2026-12-17): every kind of the traffic in a row of its own, each car a variant as
// the road would draw it (chooseVariant: its paint, its lamps' shapes, its wheels, its roof and its extras), the even
// ones facing the camera and the odd ones turned away, in the drive's synth look; to judge the cars and their mixing
// before they go by at speed. `?seed=` the variants, `&per=` cars a row, `&res=1440&ui=0` for the captures
// (rig/scripts/shot-cars.mjs). `window.__cars` for the checks.

import { PerspectiveCamera, Scene, Color, FogExp2, Matrix4, Quaternion, Vector3, Mesh, PlaneGeometry, InstancedMesh, NeutralToneMapping } from "three";
import * as WEBGPU from "three/webgpu";
import { WebGPURenderer, PostProcessing, MeshBasicNodeMaterial } from "three/webgpu";
import { pass, uniform, vec3, float, mix, smoothstep, exp, max, abs, step, fract, floor, hash, fwidth, positionWorldDirection, positionWorld, screenUV, length, interleavedGradientNoise, screenCoordinate, vec2, Fn, luminance, renderOutput, vec4 } from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { loadCars, chooseVariant, TRAFFIC, OPTION, type Variant } from "./models.ts";
import { trafficMaterial, trafficGeometry } from "./city.ts";
import { stream } from "./route.ts";
import { hashKey } from "../../../planner/src/library/rng.ts";

type N = any;
const RenderPipeline: typeof PostProcessing = (WEBGPU as unknown as { RenderPipeline?: typeof PostProcessing }).RenderPipeline ?? PostProcessing;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** The rows' order front to back (the tall ones behind), and the room each car takes along its row. */
const ROWS = ["hatch", "coupe", "sedan", "suv", "pickup", "van", "truck"] as const;
const GAP: Record<string, number> = { hatch: 6.2, coupe: 6.4, sedan: 6.6, suv: 6.8, pickup: 7.4, van: 7.2, truck: 9.6 }, ROW_GAP = 8;
const NAMES: Record<number, string> = Object.fromEntries(
  Object.entries(OPTION).flatMap(([group, o]) => Object.entries(o).map(([k, id]) => [id, group === "extra" ? k : `${group} ${k}`])),
);

async function main() {
  const params = new URLSearchParams(location.search);
  if (params.get("ui") === "0") document.body.classList.add("bare");
  const info = $<HTMLDivElement>("info"), seedIn = $<HTMLInputElement>("seed");
  seedIn.value = params.get("seed") ?? String(1 + Math.floor(Math.random() * 9999));
  const per = Math.max(2, Math.min(16, Number(params.get("per") ?? 8) || 8));

  // ---- the renderer, the scene, the picture (the drive's synth look, as the building kit's gallery)
  const canvas = $<HTMLCanvasElement>("view");
  const fixed = params.get("res") === "1440" ? [2560, 1440] : null;
  const renderer = new WebGPURenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  await renderer.init();
  renderer.toneMapping = NeutralToneMapping;
  const camera = new PerspectiveCamera(36, 16 / 9, 0.3, 4000);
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

  const scene = new Scene();
  const horizon = new Color(0.15, 0.03, 0.11);
  const skyH = uniform(horizon), skyZ = uniform(new Color(0.006, 0.001, 0.02));
  scene.backgroundNode = (() => {
    const d = positionWorldDirection as N;
    const up = max(d.y, 0);
    const cell = floor(d.x.mul(520).add(521)).add(floor(d.y.mul(520).add(521)).mul(1013)).add(floor(d.z.mul(520).add(521)).mul(7919));
    const stars = step(0.9986, hash(cell.add(77))).mul(smoothstep(0.06, 0.3, up)).mul(0.8);
    return mix(skyZ, skyH, exp(up.mul(-9)).add(exp(up.mul(-40)).mul(0.5))).add(vec3(stars));
  })();
  scene.fog = new FogExp2(horizon.clone().multiplyScalar(0.25), 0.004);

  // the city's colours as the drive's default (the traffic's lines in the second, its wheels' in the accent)
  const U = { primary: uniform(new Color("#ff2a6d")), secondary: uniform(new Color("#05d9e8")), accent: uniform(new Color("#ffd0e0")) };
  // the floor: wet asphalt, a faint grid in the first colour, a pool of light under each row
  const floorMat = new MeshBasicNodeMaterial();
  floorMat.colorNode = Fn(() => {
    const p = positionWorld as N;
    const aa = (x: N, half: number) => { const w = fwidth(x).add(1e-4); return float(1).sub(smoothstep(float(half).sub(w), float(half).add(w), x)); };
    const gx = abs(fract(p.x.div(4).add(0.5)).sub(0.5)).mul(4), gz = abs(fract(p.z.div(4).add(0.5)).sub(0.5)).mul(4);
    const grid = max(aa(gx, 0.025), aa(gz, 0.025)).mul(0.12);
    const row = exp(abs(fract(p.z.div(ROW_GAP).add(0.5)).sub(0.5)).mul(ROW_GAP).div(-2.2)).mul(0.012);
    return vec3(0.003, 0.0025, 0.006).add(U.primary.mul(grid)).add(vec3(0.6, 0.5, 0.8).mul(row));
  })();
  const ground = new Mesh(new PlaneGeometry(4000, 4000), floorMat);
  ground.rotation.x = -Math.PI / 2;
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

  // ---- the cars: a row a kind, each car its variant
  const models = await loadCars();
  const mat = trafficMaterial(U, true);
  const kinds = TRAFFIC.map((k) => {
    const t = trafficGeometry(models.traffic[k], per);
    const mesh = new InstancedMesh(t.g, mat, per);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return { ...t, mesh };
  });
  const options = kinds.map((k) => k.options);
  let cars: { kind: string; i: number; v: Variant }[] = [];
  const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), at = new Vector3(), one = new Vector3(1, 1, 1);
  function fill() {
    const seed = Math.floor(Number(seedIn.value) || 0);
    cars = [];
    ROWS.forEach((name, row) => {
      const k = TRAFFIC.indexOf(name), kind = kinds[k], width = (per - 1) * GAP[name];
      for (let i = 0; i < per; i++) {
        const v = chooseVariant(stream(hashKey(seed, `drive:gallery:${name}:${i}`)), options, k);
        cars.push({ kind: name, i, v });
        // (the even ones face the camera three-quarters on, the odd ones turned away: their nose toward -z as made)
        q.setFromAxisAngle(up, i % 2 === 0 ? Math.PI - 0.62 : -0.62);
        at.set(i * GAP[name] - width / 2, 0, -row * ROW_GAP);
        kind.mesh.setMatrixAt(i, m.compose(at, q, one));
        kind.paint.setXYZ(i, v.paint[0], v.paint[1], v.paint[2]);
        kind.mask.setX(i, v.mask);
      }
      kind.mesh.count = per;
      kind.mesh.instanceMatrix.needsUpdate = true;
      kind.paint.needsUpdate = true;
      kind.mask.needsUpdate = true;
    });
  }
  fill();
  seedIn.addEventListener("change", fill);
  $<HTMLButtonElement>("again").addEventListener("click", () => { seedIn.value = String(1 + Math.floor(Math.random() * 9999)); fill(); });

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.495;
  /** The camera: on the whole lot, or on row `row` (0 the front) from `dist` metres, `up` high. */
  function view(o: { row?: number; dist?: number; up?: number; x?: number } = {}) {
    // (a row on its own: the rows before it stood in the way)
    ROWS.forEach((name, row) => { kinds[TRAFFIC.indexOf(name)].mesh.visible = o.row === undefined || o.row === row; });
    if (o.row === undefined) {
      const mid = -((ROWS.length - 1) * ROW_GAP) / 2;
      camera.position.set(0, o.up ?? 26, mid + (o.dist ?? 62));
      controls.target.set(0, 0.5, mid + 2);
    } else {
      const z = -o.row * ROW_GAP, x = o.x ?? 0;
      camera.position.set(x, o.up ?? 3.2, z + (o.dist ?? 22));
      controls.target.set(x, 0.9, z);
    }
    controls.update();
  }
  view();

  let last = performance.now(), frames = 0, fps = 0, fpsAt = last, hold = false;
  const nodeFrame = (renderer as unknown as { _nodes: { nodeFrame: { update(): void } } })._nodes.nodeFrame;
  function draw(fresh = false) {
    if (fresh) nodeFrame.update();
    frameNo.value = (frameNo.value as number + 1) % 4096;
    controls.update();
    post.render();
  }
  renderer.setAnimationLoop(() => {
    if (hold) return;
    const now = performance.now();
    draw();
    frames++;
    if (now - fpsAt > 1000) { fps = frames; frames = 0; fpsAt = now; }
    if ((frames & 15) === 0) {
      info.innerHTML = `rows front to back: <b>${ROWS.join(", ")}</b> &nbsp; <span class="dim">${per} a row, the even ones facing you, seed ${seedIn.value}, ${fps} fps</span>`;
    }
    last = now;
  });
  addEventListener("keydown", (e) => {
    if (e.key === "s" || e.key === "S") void shot(`cars-${seedIn.value}`);
    if (e.key === "0") view();
    if (e.key >= "1" && e.key <= "7") view({ row: Number(e.key) - 1 });
  });

  /** The picture now, written to rig/spike/<name>.png by the dev server. */
  async function shot(name: string): Promise<number> {
    hold = true;
    try {
      for (let k = 0; k < 3; k++) draw(true);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
      if (blob) await fetch(`/spike/shot?name=${encodeURIComponent(name)}`, { method: "POST", body: blob });
      return blob?.size ?? 0;
    } finally { hold = false; }
  }
  (window as unknown as { __cars: unknown }).__cars = {
    view, shot,
    /** each car's kind and its options by name, row by row */
    list: () => cars.map((c) => ({ kind: c.kind, i: c.i, paint: c.v.paint, options: c.v.opts.map((o) => NAMES[o] ?? o) })),
    seed: (s: number) => { seedIn.value = String(s); fill(); },
  };
}

void main().catch((e) => { const info = document.getElementById("info"); if (info) info.textContent = `error: ${(e as Error).message}`; console.error(e); });
