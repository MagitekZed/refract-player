// The render-quality options (render.ts): all five on by default since the owner's pick (2026-11-09), `?post=off` the
// signed-off look, parsed from the URL, the stock bloom as the rig always had it,
// the soft haze structure never clear air and keeping the hard map's clumps and mean, the line AA's floor keeping a far
// core about two pixels across. (Their look was the owner's call by eye; the default scene's frames with `?post=off` are
// byte-identical to the code before them, checked with the bench's captures and scripts/pixdiff.mjs.)
import { test } from "node:test";
import assert from "node:assert/strict";
import { ACESFilmicToneMapping, AgXToneMapping, NeutralToneMapping } from "three";
import {
  RENDER_DEFAULTS, RENDER_OFF, TONE_MAPS, BLOOM_SETTINGS, LINE_AA_PX, CORE_FWHM_OF_QUAD, SOFT_NOISE_VAR,
  parseRenderOptions, hardHazeFactor, softHazeFactor, smoothLooks, smoothRow,
} from "./render";
import { LaserFans } from "./beams";
import { LaserBuffer } from "./lights";
import { loadScene } from "./scene-loader";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

test("all five are on by default (the owner's pick), ?post=off is the signed-off look, each option has its own switch", () => {
  assert.deepEqual(RENDER_DEFAULTS, { tone: "neutral", dither: true, bloom: "soft", lineAA: true, softHaze: true, hazeSmooth: true });
  assert.deepEqual(RENDER_OFF, { tone: "aces", dither: false, bloom: "stock", lineAA: false, softHaze: false, hazeSmooth: false });
  // (the sixth, 2026-11-20: the haze read through a smooth curve; its own switch over either look)
  assert.equal(parseRenderOptions(new URLSearchParams("hazesmooth=1")).hazeSmooth, true);
  assert.equal(parseRenderOptions(new URLSearchParams("hazesmooth=0")).hazeSmooth, false);
  assert.deepEqual(parseRenderOptions(new URLSearchParams("post=off&hazesmooth=1")), { ...RENDER_OFF, hazeSmooth: true });
  assert.equal(parseRenderOptions(new URLSearchParams("hazesmooth=yes")).hazeSmooth, RENDER_DEFAULTS.hazeSmooth);
  assert.deepEqual(parseRenderOptions(new URLSearchParams("")), RENDER_DEFAULTS);
  assert.deepEqual(parseRenderOptions(new URLSearchParams("post=off")), RENDER_OFF);
  assert.deepEqual(parseRenderOptions(new URLSearchParams("tone=aces&dither=0&bloom=stock&lineaa=0&softhaze=0&hazesmooth=0")), RENDER_OFF);
  assert.deepEqual(parseRenderOptions(new URLSearchParams("post=off&softhaze=1")), { ...RENDER_OFF, softHaze: true }, "one option over the old look");
  assert.deepEqual(parseRenderOptions(new URLSearchParams("dither=0")), { ...RENDER_DEFAULTS, dither: false }, "one option off the new look");
  assert.equal(parseRenderOptions(new URLSearchParams("tone=agx")).tone, "agx");
  assert.deepEqual(parseRenderOptions(new URLSearchParams("tone=filmic&dither=yes&bloom=big&lineaa=true&post=maybe")), RENDER_DEFAULTS, "anything else is ignored");
  assert.deepEqual(TONE_MAPS, { aces: ACESFilmicToneMapping, agx: AgXToneMapping, neutral: NeutralToneMapping });
  // main.ts called bloom(base, strength, 0.6, 0.9) and left BloomNode's knee at its 0.01 default
  assert.deepEqual(BLOOM_SETTINGS.stock, { threshold: 0.9, knee: 0.01, radius: 0.6 });
  assert.ok(BLOOM_SETTINGS.soft.threshold < BLOOM_SETTINGS.stock.threshold && BLOOM_SETTINGS.soft.knee > 0.5 && BLOOM_SETTINGS.soft.radius > BLOOM_SETTINGS.stock.radius);
});

test("the soft haze structure never reaches clear air, keeps the clumps and the mean; the hard one clamps", () => {
  for (const amount of [0.3, 0.65, 0.7, 1]) {
    for (let nn = -0.8; nn <= 0.8; nn += 0.01) assert.ok(softHazeFactor(nn, amount) > (amount <= 0.7 ? 0.15 : 0), `soft at ${nn.toFixed(2)}, amount ${amount}`);
    // the voids: the hard map is clear air below -1 / (4 amount), the soft keeps a share of the haze there
    assert.equal(hardHazeFactor(-0.4, amount) === 0, amount >= 0.625);
    // the clumps: within 10 % of the hard map's at +0.4 for the shows' amounts
    if (amount >= 0.65 && amount <= 0.7) assert.ok(Math.abs(softHazeFactor(0.4, amount) / hardHazeFactor(0.4, amount) - 1) < 0.1, `clump at amount ${amount}`);
  }
  assert.ok(softHazeFactor(-0.4, 0.7) > 0.4, "a void keeps about half the haze at the shows' amount");
  // the mean over noise of the variance the kernel assumes (a fixed-seed Gaussian sample) stays at 1 within 2 %
  let s = 7, sum = 0;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const N = 20000;
  for (let i = 0; i < N; i++) { const g = Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd()); sum += softHazeFactor(g * Math.sqrt(SOFT_NOISE_VAR), 0.7); }
  assert.ok(Math.abs(sum / N - 1) < 0.02, `mean ${(sum / N).toFixed(3)}`);
  // smooth: no kink anywhere (the hard map's slope jumps at its clamp)
  for (let nn = -0.8; nn < 0.8; nn += 0.01) {
    const a = softHazeFactor(nn - 0.005, 0.7), b = softHazeFactor(nn, 0.7), c = softHazeFactor(nn + 0.005, 0.7);
    assert.ok(Math.abs(c - 2 * b + a) < 1e-3, `second difference at ${nn.toFixed(2)}`);
  }
});

test("the line AA keeps a core about two pixels across; a new LaserFans starts with it off (the page applies the options)", () => {
  assert.ok(Math.abs(Math.exp(-7 * CORE_FWHM_OF_QUAD * CORE_FWHM_OF_QUAD) - 0.5) < 1e-12, "the core's profile is half as bright there");
  assert.ok(LINE_AA_PX * CORE_FWHM_OF_QUAD >= 1.8 && LINE_AA_PX * CORE_FWHM_OF_QUAD <= 2.5, `${(LINE_AA_PX * CORE_FWHM_OF_QUAD).toFixed(2)} px`);
  // the signed-off 0.13 m quad reaches the floor about 35 m from the wide camera (fov 48 at 1440 px)
  const pxAngle = (2 * Math.tan((24 * Math.PI) / 180)) / 1440;
  assert.ok(Math.abs(0.13 / (LINE_AA_PX * pxAngle) - 35) < 1.5);
  loadScene(JSON.parse(fs.readFileSync(path.join(here, "..", "scenes", "default.json"), "utf-8")), "default");
  const fans = new LaserFans(new LaserBuffer());
  assert.equal(fans.u.aa.value, 0);
});

test("the haze read through a smooth curve across its columns (the owner's go-ahead: \"smoother beam edges in the haze\"): two straight-line looks a way are the cubic curve's four weights exactly; a level haze stays level and a steady slope stays that slope; a hard edge between two columns is drawn with no corner where a straight line between columns has one at every column's middle", () => {
  // the curve's own four weights at a place f between two columns' middles
  const four = (f: number) => [(1 - f) ** 3 / 6, (3 * f ** 3 - 6 * f * f + 4) / 6, (-3 * f ** 3 + 3 * f * f + 3 * f + 1) / 6, f ** 3 / 6];
  for (let f = 0; f <= 1.0001; f += 0.0625) {
    const { h, g } = smoothLooks(Math.min(f, 1)), w = four(Math.min(f, 1));
    assert.ok(Math.abs(g[0] + g[1] - 1) < 1e-12, "the two looks' shares are the whole");
    assert.ok(h[0] >= -1 - 1e-12 && h[0] <= 1e-12 && h[1] >= 1 - 1e-12 && h[1] <= 2 + 1e-12, `the first look between the column before and this one, the second between the next two (${h})`);
    // each look's straight line between its two neighbours gives them the curve's weights
    const got = [g[0] * -h[0], g[0] * (1 + h[0]), g[1] * (2 - h[1]), g[1] * (h[1] - 1)];
    for (let k = 0; k < 4; k++) assert.ok(Math.abs(got[k] - w[k]) < 1e-12, `weight ${k} at ${f}: ${got[k]} and ${w[k]}`);
  }
  // a row read that way is the curve through it
  const row = [0.2, 0.9, 0.1, 0.7, 0.4, 1.3, 0.0, 0.6, 0.5, 0.8];
  for (let x = 1; x <= 7.999; x += 0.37) {
    const i = Math.floor(x), w = four(x - i), direct = w[0] * row[i - 1] + w[1] * row[i] + w[2] * row[i + 1] + w[3] * row[i + 2];
    assert.ok(Math.abs(smoothRow(row, x) - direct) < 1e-12, `at ${x.toFixed(2)}`);
  }
  // a level haze stays level; a steady slope stays that slope (nothing is dimmed, brightened or shifted)
  for (let x = 1; x <= 7; x += 0.21) {
    assert.ok(Math.abs(smoothRow(row.map(() => 0.37), x) - 0.37) < 1e-12);
    assert.ok(Math.abs(smoothRow(row.map((_, k) => 0.1 * k + 0.05), x) - (0.1 * x + 0.05)) < 1e-12);
  }
  // a hard edge: dark columns, then lit ones. Read by a straight line between columns it is a ramp one column wide
  // with a corner at each end; read through the curve it rises smoothly over two, never past its ends, the same shape
  // either side of the edge's middle
  const edge = [0, 0, 0, 0, 1, 1, 1, 1], line = (x: number) => { const i = Math.floor(x); return edge[i] * (1 - (x - i)) + edge[i + 1] * (x - i); };
  let last = -1, bend = 0, bendLine = 0;
  const step = 0.05;
  for (let x = 1.5; x <= 5.5; x += step) {
    const v = smoothRow(edge, x);
    assert.ok(v >= -1e-12 && v <= 1 + 1e-12 && v >= last - 1e-12, `rising, inside its ends, at ${x.toFixed(2)}`);
    assert.ok(Math.abs(v + smoothRow(edge, 7 - x) - 1) < 1e-12, "the same either side of the edge's middle (3.5)");
    last = v;
    bend = Math.max(bend, Math.abs(smoothRow(edge, x + step) - 2 * v + smoothRow(edge, x - step)));
    bendLine = Math.max(bendLine, Math.abs(line(x + step) - 2 * line(x) + line(x - step)));
  }
  assert.ok(Math.abs(smoothRow(edge, 3.5) - 0.5) < 1e-12, "half lit at the edge's middle");
  assert.ok(bend < bendLine * 0.12, `no corner: the slope turns ${(bend / bendLine).toFixed(3)} as sharply as the straight line's`);
  assert.ok(smoothRow(edge, 2.5) > 0.01 && smoothRow(edge, 2.5) < 0.05 && smoothRow(edge, 4.5) > 0.95, "over two columns: a column from the edge it is within a twentieth of its end");
  // the shader's words are these sums, across and up; the page tells the haze the option
  const haze = fs.readFileSync(path.join(here, "volumetrics.ts"), "utf-8"), main = fs.readFileSync(path.join(here, "main.ts"), "utf-8");
  assert.ok(haze.includes("If(u.smooth.greaterThan(0.5), () => {") && haze.includes("f.assign(texture3D(this.integTex, vec3(cx, cy, w)));"), "the one straight-line look without it, as it was");
  assert.ok(haze.includes("const sx = cx.mul(nx).sub(0.5), sy = cy.mul(ny).sub(0.5);"), "from the texels' middles");
  assert.ok(haze.includes("const w0 = float(1).sub(t.mul(3)).add(t2.mul(3)).sub(t3).div(6), w1 = float(4).sub(t2.mul(6)).add(t3.mul(3)).div(6), w3 = t3.div(6);"));
  assert.ok(haze.includes("return { h0: w1.div(g0).sub(1), h1: w3.div(g1).add(1), g0, g1 };") && haze.includes("const g0 = w0.add(w1), g1 = float(1).sub(g0);"));
  assert.ok(haze.includes("const x0 = ix.add(X.h0).add(0.5).div(nx), x1 = ix.add(X.h1).add(0.5).div(nx), y0 = iy.add(Y.h0).add(0.5).div(ny), y1 = iy.add(Y.h1).add(0.5).div(ny);"));
  assert.ok(haze.includes("f.assign(look(x0, y0).mul(Y.g0).add(look(x0, y1).mul(Y.g1)).mul(X.g0).add(look(x1, y0).mul(Y.g0).add(look(x1, y1).mul(Y.g1)).mul(X.g1)));"));
  assert.equal((main.match(/fog\.u\.smooth\.value = renderOpts\.hazeSmooth \? 1 : 0;/g) ?? []).length, 2, "where the haze is built, and where an option is switched");
});
