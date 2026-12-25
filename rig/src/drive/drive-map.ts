// The night drive's city from above (drive-map.html; the grid plan's phase G1, docs/DRIVE-GRID-PLAN.md): a song's road
// and the city grid-plan.ts lays round it, drawn flat, to check the layout before anything of it is built in 3D. The
// road coloured by its districts, the streets by their kind (avenues wide and bright, local streets, alleys, the
// frontage streets, the banks, a seam's park strip, rail line or canal), the blocks by their district or what they
// hold, the lots inside them (a vista's lot gold), the water, the landmarks, the exits and the crossing decks.
// `?track=<slug>` (Sandstorm by default), `&seed=<n>`, `&reach=450` for the fallback, `&s=<m>&zoom=<px a metre>` to
// look at one place, `&limits=1` with the limits drawn (K), `&res=1440` to draw at 2560 x 1440, `&ui=0` without the page's bar, `&legend=0` without the legend.
// `window.__map` has the plan, `look(s, zoom)` and `capture(name)` for the checks (rig/scripts/shot-map.mjs).
import { driveSong } from "./song.ts";
import { frameAt, type District } from "./route.ts";
import { crossingPath } from "./freeway-plan.ts";
import { sOf, riverRungs } from "./ground.ts";
import { riverXZ } from "./landmarks-plan.ts";
import { planWorld, planGrid, GRID_REACH, type GridPlan, type GridWorld, type Block, type StreetKind, type P } from "./grid-plan.ts";
import { cleanTitle } from "../wall-text.ts";
import { planStreetDraw, along, rot } from "./streets-plan.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
const track = (params.get("track") || "sandstorm").replace(/[^a-z0-9-]/g, "");
const seedAsk = params.get("seed");
const reach = Number(params.get("reach")) === 450 ? 450 : GRID_REACH;
const info = $<HTMLDivElement>("info");
if (params.get("ui") === "0") document.body.classList.add("bare");
if (params.get("legend") === "0") document.body.classList.add("nolegend");

// ---- the colours (a dark map: the blocks muted, the streets and the road light on them)
const DISTRICT_FILL: Record<District, string> = { downtown: "#463a78", strip: "#7e3560", waterfront: "#2c6272", highway: "#454a58", ramp: "#524c6e", tunnel: "#2a2a34", outskirts: "#3a3226" };
const ROAD: Record<District, string> = { downtown: "#c4a2ff", strip: "#ff6fb4", waterfront: "#6fdcec", highway: "#eeeef8", ramp: "#c8baff", tunnel: "#9090a0", outskirts: "#c8a070" };
const USE_FILL: Record<string, string> = {
  park: "#2c5a33", riverside: "#2c5a33", plaza: "#6a6450", railyard: "#5e4a30", campus: "#35587a", market: "#7a5a2a", yard: "#5e4a30", depot: "#4e4a3a",
  tower: "#8a6a18", stadium: "#8a6a18", port: "#33414e",
};
const KIND_FILL: Partial<Record<Block["kind"], string>> = { tunnel: "#24242c", infield: "#26382a", port: "#33414e" };
const STREET_STYLE: Record<StreetKind, { col: string; dash?: number[] }> = {
  road: { col: "#eeeef8" }, frontage: { col: "#9a9ab4" }, avenue: { col: "#d8d8e6" }, local: { col: "#8c8c9e" }, alley: { col: "#5a5a6c" },
  bank: { col: "#6ab0d0" }, park: { col: "#3c8a4c" }, rail: { col: "#b07a52", dash: [8, 5] }, canal: { col: "#3a82c0" },
};
const WATER = "#123c5c";

interface Layer { path: Path2D; fill?: string; stroke?: string; width?: number; minPx?: number; dash?: number[]; alpha?: number; lots?: boolean; limits?: boolean; drawn?: boolean }

async function start() {
  info.textContent = `reading ${track}...`;
  const res = await fetch(`/maps/${track}.json`);
  if (!res.ok) throw new Error(`no song map for ${track} (${res.status})`);
  const song = driveSong(await res.json(), seedAsk && /^\d+$/.test(seedAsk) ? Number(seedAsk) : undefined);
  const r = song.route;
  const title = await fetch(`/api/track?track=${track}`).then((x) => x.json()).then((j: { title?: string | null }) => j.title).catch(() => null);
  $<HTMLInputElement>("seed").value = String(song.seed);
  const t0 = performance.now();
  const world: GridWorld = planWorld(r);
  const tWorld = performance.now() - t0;
  const plan: GridPlan = planGrid(r, world, reach);
  (window as unknown as { __map: unknown }).__map = { plan, world, route: r };

  // ---- the layers, in the world's metres (x right, z down the screen: the road's heading 0 runs up it)
  const layers: Layer[] = [];
  const poly = (p: Path2D, pts: P[]) => { p.moveTo(pts[0][0], pts[0][1]); for (let k = 1; k < pts.length; k++) p.lineTo(pts[k][0], pts[k][1]); p.closePath(); };
  const line = (p: Path2D, pts: P[]) => { p.moveTo(pts[0][0], pts[0][1]); for (let k = 1; k < pts.length; k++) p.lineTo(pts[k][0], pts[k][1]); };
  // the water: each side's bays, bands of near to far, and the river, its straight course from the deck's edge out
  {
    const p = new Path2D(), W = world.water, B = W.bay;
    for (const i of [0, 1] as const) {
      const side = i ? 1 : -1;
      let k = 0;
      while (k < W.n) {
        if (!isFinite(B.near[i][k])) { k++; continue; }
        const a: P[] = [], b: P[] = [];
        for (; k < W.n && isFinite(B.near[i][k]); k++) {
          const f = frameAt(r, sOf(k));
          a.push([f.x + f.rx * side * B.near[i][k], f.z + f.rz * side * B.near[i][k]]);
          b.push([f.x + f.rx * side * B.far[i][k], f.z + f.rz * side * B.far[i][k]]);
        }
        poly(p, [...a, ...b.reverse()]);
      }
      const rv = W.river, rungs = rv ? riverRungs(r, rv, i) : [];
      if (rv && rungs.length >= 2) poly(p, [...rungs.map((q) => riverXZ(rv, q.t, q.u0)), ...rungs.reverse().map((q) => riverXZ(rv, q.t, q.u1))]);
    }
    layers.push({ path: p, fill: WATER });
  }
  // the blocks, by what fills them
  const fills = new Map<string, Path2D>();
  const fillOf = (b: Block) => (b.use && USE_FILL[b.use]) || KIND_FILL[b.kind] || DISTRICT_FILL[b.district];
  for (const b of plan.blocks) {
    const c = fillOf(b);
    let p = fills.get(c);
    if (!p) fills.set(c, (p = new Path2D()));
    poly(p, b.pts);
  }
  for (const [c, p] of fills) layers.push({ path: p, fill: c });
  const landmarkEdge = new Path2D();
  for (const b of plan.blocks) if (b.kind === "landmark") poly(landmarkEdge, b.pts);
  layers.push({ path: landmarkEdge, stroke: "#ffcf4a", width: 0, minPx: 2 });
  // the lots: outlined, a corner's a shade lighter, a vista's gold
  const lotsP = new Path2D(), cornersP = new Path2D(), vistasP = new Path2D();
  for (const l of plan.lots) poly(l.vista ? vistasP : l.corner ? cornersP : lotsP, l.pts);
  layers.push({ path: cornersP, fill: "rgba(255,255,255,0.07)", lots: true });
  layers.push({ path: vistasP, fill: "rgba(255,200,80,0.55)", lots: true });
  layers.push({ path: lotsP, stroke: "rgba(255,255,255,0.22)", width: 0, minPx: 0.6, lots: true });
  layers.push({ path: cornersP, stroke: "rgba(255,255,255,0.3)", width: 0, minPx: 0.6, lots: true });
  // the streets: as wide as their carriageways, the narrow ones a pixel at the least
  const byKind = new Map<string, Path2D>();
  for (const st of plan.streets) {
    if (st.kind === "road") continue;
    const key = st.kind;
    let p = byKind.get(key);
    if (!p) byKind.set(key, (p = new Path2D()));
    line(p, st.pts);
  }
  const ORDER: StreetKind[] = ["park", "canal", "rail", "alley", "bank", "local", "frontage", "avenue"];
  // (their pavements first, a shade off the ground)
  for (const k of ORDER) {
    const p = byKind.get(k);
    const st = plan.streets.find((s) => s.kind === k);
    if (p && st && st.walk > 0) layers.push({ path: p, stroke: "#1b1b24", width: 2 * (st.half + st.walk), minPx: 0, lots: false });
  }
  for (const k of ORDER) {
    const p = byKind.get(k);
    if (!p) continue;
    const half = plan.streets.find((s) => s.kind === k)!.half;
    layers.push({ path: p, stroke: STREET_STYLE[k].col, width: 2 * half, minPx: k === "alley" ? 0.6 : k === "avenue" ? 1.6 : 1, dash: STREET_STYLE[k].dash, alpha: k === "park" ? 0.75 : 1 });
  }
  // the crossing decks over the road, the exits' ramps and streets
  const decks = new Path2D();
  for (const c of world.crossings) line(decks, crossingPath(r, c));
  layers.push({ path: decks, stroke: "#4ae0ff", width: 3, minPx: 1.2, dash: [10, 6] });
  const ramps = new Path2D();
  for (const e of world.exits) line(ramps, e.pts.map((q) => [q.x, q.z] as P));
  layers.push({ path: ramps, stroke: "#ffa04a", width: 5.2, minPx: 1.6 });
  // the road: its districts' colours, the outskirts' too (no grid there)
  const roadBy = new Map<District, Path2D>();
  for (const sec of r.sections) {
    const a = Math.max(sec.s0, -400), b = Math.min(sec.s1, r.length + 300);
    if (b <= a) continue;
    const pts: P[] = [];
    for (let s = a; s <= b; s += 10) { const f = frameAt(r, s); pts.push([f.x, f.z]); }
    const f = frameAt(r, b); pts.push([f.x, f.z]);
    let p = roadBy.get(sec.district);
    if (!p) roadBy.set(sec.district, (p = new Path2D()));
    line(p, pts);
  }
  for (const p of roadBy.values()) layers.push({ path: p, stroke: "#06060a", width: 21, minPx: 5 });
  for (const [d, p] of roadBy) layers.push({ path: p, stroke: ROAD[d], width: 15, minPx: 2.6 });
  // the landmarks: the tower's lot, the stadium's wall, the bridge's span
  const lmP = new Path2D(), lm = world.landmarks;
  if (lm.tower) {
    const t = lm.tower, h = t.w / 2, c = Math.cos(-t.rot), s = Math.sin(-t.rot);
    poly(lmP, [[-h, -h], [h, -h], [h, h], [-h, h]].map(([x, z]) => [t.x + x * c - z * s, t.z + x * s + z * c] as P));
  }
  if (lm.stadium) {
    const st = lm.stadium, pts: P[] = [];
    const fx = Math.sin(st.heading), fz = -Math.cos(st.heading), rx = -fz, rz = fx;
    for (let k = 0; k < 48; k++) { const a = (k / 48) * Math.PI * 2, u = Math.cos(a) * st.wide / 2, v = Math.sin(a) * st.long / 2; pts.push([st.x + rx * u + fx * v, st.z + rz * u + fz * v]); }
    poly(lmP, pts);
  }
  if (lm.bridge) {
    const pts: P[] = [];
    for (let s = lm.bridge.a; s <= lm.bridge.b; s += 10) { const f = frameAt(r, s); pts.push([f.x, f.z]); }
    line(lmP, pts);
  }
  layers.push({ path: lmP, stroke: "#ffcf4a", width: 4, minPx: 2 });
  // the limits (K): how far each side may go, and where a bend's inside stops it
  const limP = new Path2D(), bendP = new Path2D();
  {
    const L = plan.limits;
    for (const i of [0, 1] as const) {
      const side = i ? 1 : -1;
      for (const [arr, p] of [[L.reach[i], limP], [L.bend[i], bendP]] as const) {
        let open = false;
        for (let k = 0; k < arr.length; k += 2) {
          const s = L.s0 + k * L.step, m = arr[k];
          if (!isFinite(m) || m > reach + 50) { open = false; continue; }
          const f = frameAt(r, s), x = f.x + f.rx * side * m, z = f.z + f.rz * side * m;
          if (open) p.lineTo(x, z); else p.moveTo(x, z);
          open = true;
        }
      }
    }
  }
  layers.push({ path: limP, stroke: "#ff4a6a", width: 0, minPx: 1.4, dash: [6, 4], limits: true });
  layers.push({ path: bendP, stroke: "#6aff8a", width: 0, minPx: 1.2, dash: [2, 4], limits: true });
  // the streets as drawn (D; the grid plan's G2, streets-plan.ts): each link's carriageway and pavements, the junctions'
  // patches and corners, the lamps and the signals
  const drawn = planStreetDraw(r, plan, world);
  {
    const carriage = new Path2D(), walks = new Path2D(), boxes = new Path2D(), corners = new Path2D(), lampsP = new Path2D(), sigP = new Path2D();
    const outline = (p: Path2D, pts: [number, number][]) => { p.moveTo(pts[0][0], pts[0][1]); for (const q of pts.slice(1)) p.lineTo(q[0], q[1]); p.closePath(); };
    for (const ln of drawn.links) {
      const st = drawn.streets[ln.street];
      const us = [ln.a, ...st.cum.filter((u) => u > ln.a + 0.05 && u < ln.b - 0.05), ln.b];
      const side = (v0: number, v1: number) => {
        const a: [number, number][] = [], b: [number, number][] = [];
        for (const u of us) { const { p, t } = along(st, u), n = rot(t); a.push([p[0] + n[0] * v0, p[1] + n[1] * v0]); b.push([p[0] + n[0] * v1, p[1] + n[1] * v1]); }
        return [...a, ...b.reverse()];
      };
      outline(carriage, side(-st.half, st.half));
      if (st.walk > 0.05) { outline(walks, side(st.half, st.half + st.walk)); outline(walks, side(-st.half - st.walk, -st.half)); }
    }
    for (const J of drawn.junctions) { if (J.box.length >= 3) outline(boxes, J.box); for (const c of J.corners) outline(corners, c.pts); }
    for (const l of drawn.lamps) { lampsP.moveTo(l.x + 1.2, l.z); lampsP.arc(l.x, l.z, 1.2, 0, Math.PI * 2); }
    for (const sg of drawn.signals) { sigP.moveTo(sg.x + 1.5, sg.z); sigP.arc(sg.x, sg.z, 1.5, 0, Math.PI * 2); }
    layers.push({ path: walks, fill: "#3a3a4e", drawn: true });
    layers.push({ path: corners, fill: "#5a8aff", alpha: 0.8, drawn: true });
    layers.push({ path: carriage, fill: "#15151c", drawn: true });
    layers.push({ path: boxes, fill: "#ff4f9a", alpha: 0.75, drawn: true });
    layers.push({ path: lampsP, fill: "#ffd060", drawn: true });
    layers.push({ path: sigP, fill: "#46ff9a", drawn: true });
  }

  // ---- the view: fit, pan, zoom
  const canvas = $<HTMLCanvasElement>("view");
  const ctx = canvas.getContext("2d")!;
  const fixed = params.get("res") === "1440" ? [2560, 1440] : null;
  let W = 0, H = 0;
  const bounds = (() => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const b of plan.blocks) for (const [x, z] of b.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    for (let k = 0; k < r.x.length; k += 10) { x0 = Math.min(x0, r.x[k]); x1 = Math.max(x1, r.x[k]); z0 = Math.min(z0, r.z[k]); z1 = Math.max(z1, r.z[k]); }
    return { x0, x1, z0, z1 };
  })();
  const view = { cx: 0, cz: 0, zoom: 1 };
  const fit = () => {
    view.cx = (bounds.x0 + bounds.x1) / 2; view.cz = (bounds.z0 + bounds.z1) / 2;
    view.zoom = 0.94 * Math.min(W / (bounds.x1 - bounds.x0), H / (bounds.z1 - bounds.z0));
  };
  let showLots = true, showLimits = params.get("limits") === "1", showDrawn = params.get("drawn") === "1";
  const resize = () => {
    W = fixed ? fixed[0] : Math.round(canvas.clientWidth * devicePixelRatio);
    H = fixed ? fixed[1] : Math.round(canvas.clientHeight * devicePixelRatio);
    canvas.width = W; canvas.height = H;
  };
  let queued = false;
  const draw = () => {
    queued = false;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#06060a";
    ctx.fillRect(0, 0, W, H);
    const z = view.zoom;
    ctx.setTransform(z, 0, 0, z, W / 2 - view.cx * z, H / 2 - view.cz * z);
    ctx.lineJoin = "round"; ctx.lineCap = "butt";
    for (const l of layers) {
      if (l.lots && (!showLots || z < 0.35)) continue;
      if (l.limits && !showLimits) continue;
      if (l.drawn && !showDrawn) continue;
      ctx.globalAlpha = l.alpha ?? 1;
      if (l.fill) { ctx.fillStyle = l.fill; ctx.fill(l.path); }
      if (l.stroke) {
        ctx.strokeStyle = l.stroke;
        ctx.lineWidth = Math.max(l.width ?? 0, (l.minPx ?? 1) / z);
        ctx.setLineDash(l.dash ? l.dash.map((d) => d / Math.min(1, z)) : []);
        ctx.stroke(l.path);
      }
    }
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
    // a scale bar
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const m = [50, 100, 200, 500, 1000, 2000].find((x) => x * z > 90) ?? 2000;
    ctx.fillStyle = "#c8c8d0"; ctx.fillRect(20, H - 24, m * z, 3);
    ctx.font = `${Math.round(12 * devicePixelRatio)}px system-ui`; ctx.fillText(`${m} m`, 20, H - 30);
  };
  const redraw = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };
  resize();
  fit();
  const sAsk = params.get("s"), zAsk = params.get("zoom");
  if (sAsk && isFinite(Number(sAsk))) { const f = frameAt(r, Number(sAsk)); view.cx = f.x; view.cz = f.z; if (zAsk && Number(zAsk) > 0) view.zoom = Number(zAsk); }
  draw();
  addEventListener("resize", () => { if (!fixed) { resize(); redraw(); } });

  // pan and zoom
  const scale = () => canvas.width / canvas.clientWidth;
  let drag: { x: number; y: number; cx: number; cz: number; moved: boolean } | null = null;
  canvas.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, cx: view.cx, cz: view.cz, moved: false }; canvas.setPointerCapture(e.pointerId); canvas.classList.add("drag"); });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
    view.cx = drag.cx - (dx * scale()) / view.zoom; view.cz = drag.cz - (dy * scale()) / view.zoom;
    redraw();
  });
  canvas.addEventListener("pointerup", (e) => {
    canvas.classList.remove("drag");
    if (drag && !drag.moved) pickAt(e);
    drag = null;
  });
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const k = Math.exp(-e.deltaY * 0.0015);
    const px = e.offsetX * scale(), py = e.offsetY * scale();
    const wx = view.cx + (px - W / 2) / view.zoom, wz = view.cz + (py - H / 2) / view.zoom;
    view.zoom = Math.max(0.01, Math.min(40, view.zoom * k));
    view.cx = wx - (px - W / 2) / view.zoom; view.cz = wz - (py - H / 2) / view.zoom;
    redraw();
  }, { passive: false });

  // a block clicked: what it is
  const pick = $<HTMLDivElement>("pick");
  const inside = (pts: P[], x: number, z: number) => {
    let inn = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) if (pts[i][1] > z !== pts[j][1] > z && x < ((pts[j][0] - pts[i][0]) * (z - pts[i][1])) / (pts[j][1] - pts[i][1]) + pts[i][0]) inn = !inn;
    return inn;
  };
  const pickAt = (e: PointerEvent) => {
    const x = view.cx + (e.offsetX * scale() - W / 2) / view.zoom, z = view.cz + (e.offsetY * scale() - H / 2) / view.zoom;
    const b = plan.blocks.find((q) => inside(q.pts, x, z));
    if (!b) { pick.style.display = "none"; return; }
    const ss = b.sl.map((p) => p[0]), ls = b.sl.map((p) => Math.abs(p[1]));
    const faces = [...new Set(b.edges.filter((i) => i >= 0).map((i) => plan.streets[i].kind + (plan.streets[i].role ? ` (${plan.streets[i].role})` : "")))];
    pick.innerHTML = `<b>${b.kind}${b.use ? `: ${b.use}` : ""}</b> &nbsp; ${b.district}, band ${b.band}, ${b.side < 0 ? "left" : b.side > 0 ? "right" : "across"}<br>` +
      `${Math.round(Math.min(...ss))}–${Math.round(Math.max(...ss))} m along, ${Math.round(Math.min(...ls))}–${Math.round(Math.max(...ls))} m out, ${Math.round(b.area)} m²<br>` +
      `${b.lots[1] - b.lots[0]} lots${b.alley !== null ? ", an alley" : ""}; faces ${faces.join(", ") || "nothing"}`;
    pick.style.display = "block";
  };

  // ---- the page's chrome
  const lotsBox = $<HTMLInputElement>("lots");
  lotsBox.onchange = () => { showLots = lotsBox.checked; redraw(); };
  const reachSel = $<HTMLSelectElement>("reach");
  reachSel.value = String(reach);
  reachSel.onchange = () => { params.set("reach", reachSel.value); location.search = params.toString(); };
  $<HTMLInputElement>("seed").onchange = (e) => { params.set("seed", (e.target as HTMLInputElement).value); location.search = params.toString(); };
  const pickSel = $<HTMLSelectElement>("track");
  fetch("/api/player/state").then((x) => x.json()).then((s: { tracks?: { slug: string; title?: string; artist?: string; status?: string }[] }) => {
    const ready = (s.tracks ?? []).filter((x) => x.status === "ready").map((x) => ({ slug: x.slug, label: `${x.artist ?? ""}${x.artist ? " – " : ""}${cleanTitle(x.title ?? x.slug)}` }));
    if (!ready.some((x) => x.slug === track)) ready.unshift({ slug: track, label: title ?? track });
    pickSel.innerHTML = ready.map((x) => `<option value="${x.slug}"${x.slug === track ? " selected" : ""}>${x.label.replace(/</g, "&lt;")}</option>`).join("");
  }).catch(() => { pickSel.innerHTML = `<option>${track}</option>`; });
  pickSel.onchange = () => { params.set("track", pickSel.value); params.delete("seed"); params.delete("s"); params.delete("zoom"); location.search = params.toString(); };
  addEventListener("keydown", (e) => {
    if ((e.target as HTMLElement).tagName === "INPUT" || (e.target as HTMLElement).tagName === "SELECT") return;
    if (e.key === "f" || e.key === "F") { fit(); redraw(); }
    if (e.key === "l" || e.key === "L") { showLots = !showLots; lotsBox.checked = showLots; redraw(); }
    if (e.key === "k" || e.key === "K") { showLimits = !showLimits; redraw(); }
    if (e.key === "d" || e.key === "D") { showDrawn = !showDrawn; redraw(); }
    if (e.key === "h" || e.key === "H") { document.body.classList.toggle("bare"); if (!fixed) { resize(); redraw(); } }
    if (e.key === "s" || e.key === "S") void capture(`drive-map-${track}${reach !== GRID_REACH ? `-${reach}` : ""}`);
  });
  const capture = async (name: string) => {
    draw();
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/png"));
    if (blob) await fetch(`/spike/shot?name=${encodeURIComponent(name)}`, { method: "POST", body: blob });
    return name;
  };
  (window as unknown as { __map: Record<string, unknown> }).__map.capture = capture;
  (window as unknown as { __map: Record<string, unknown> }).__map.look = (s: number | null, zoom: number) => {
    if (s === null) fit();
    else { const f = frameAt(r, s); view.cx = f.x; view.cz = f.z; view.zoom = zoom; }
    draw();
  };

  // the legend and the numbers
  const sw = (c: string, label: string) => `<div><span class="sw" style="background:${c}"></span>${label}</div>`;
  const ln = (c: string, w: number, label: string, dash = false) => `<div><span class="ln" style="border-top:${w}px ${dash ? "dashed" : "solid"} ${c}"></span>${label}</div>`;
  $<HTMLDivElement>("legend").innerHTML =
    `<h4>Blocks</h4>${sw(DISTRICT_FILL.downtown, "downtown")}${sw(DISTRICT_FILL.strip, "strip")}${sw(DISTRICT_FILL.waterfront, "waterfront")}${sw(DISTRICT_FILL.highway, "highway")}${sw(DISTRICT_FILL.ramp, "ramp")}` +
    `${sw(USE_FILL.park, "park")}${sw(USE_FILL.plaza, "plaza")}${sw(USE_FILL.railyard, "rail yard, yard")}${sw(USE_FILL.campus, "campus")}${sw(USE_FILL.market, "market")}${sw(USE_FILL.tower, "landmark")}${sw(USE_FILL.port, "port")}${sw(KIND_FILL.tunnel!, "tunnel")}${sw(WATER, "water")}` +
    `${sw("rgba(255,200,80,0.55)", "vista lot")}` +
    `<h4>Streets</h4>${ln(ROAD.highway, 4, "the road (by district)")}${ln(STREET_STYLE.avenue.col, 3, "avenue")}${ln(STREET_STYLE.local.col, 2, "local")}${ln(STREET_STYLE.frontage.col, 2, "frontage")}${ln(STREET_STYLE.alley.col, 1, "alley")}` +
    `${ln(STREET_STYLE.bank.col, 2, "bank")}${ln(STREET_STYLE.rail.col, 2, "rail", true)}${ln(STREET_STYLE.canal.col, 3, "canal")}${ln(STREET_STYLE.park.col, 4, "park strip")}${ln("#ffa04a", 3, "exit")}${ln("#4ae0ff", 2, "crossing deck", true)}`;
  const st = plan.stats;
  const km = Object.values(st.km).reduce((a, b) => a + (b ?? 0), 0);
  info.innerHTML = `<b>${(title ?? track).replace(/</g, "&lt;")}</b> &nbsp; ${(r.length / 1000).toFixed(1)} km of road, reach ${reach} m &nbsp; ` +
    `${plan.blocks.length} blocks, ${st.lots} lots (${st.corners} corners, ${st.vistas} vistas), ${plan.streets.length} streets (${km.toFixed(0)} km: ${st.km.avenue ?? 0} avenue, ${st.km.local ?? 0} local, ${st.km.alley ?? 0} alley), ` +
    `${st.diagonals} diagonals, ${st.superblocks} superblocks, ${st.wedges} wedges, ${st.offsets} offsets, exits joined ${st.joined}/${st.exits} &nbsp; ` +
    `<span class="dim">planned in ${plan.ms.toFixed(0)} ms (+${tWorld.toFixed(0)} ms its world), seed ${song.seed}, class ${song.reading.energy.class}</span>`;
}

start().catch((e) => { info.textContent = String(e?.stack ?? e); console.error(e); });
