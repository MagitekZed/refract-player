import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rig = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel: string) => fs.readFileSync(path.join(rig, rel), "utf-8");

test("the test server is given a mirror of the library and never the real folder (the player's service stops a running import of whatever queue it finds: server/importer.ts): its own folder in the OS's temp, the list, the playlists and the game's best runs copied, the queue's file never copied and the mirror's own removed, the maps linked or copied, nothing removed recursively, imports turned to a stand-in that exits", () => {
  const src = read("scripts/test-server.mjs");
  assert.match(src, /const real = realLibrary\(\), mirror = path\.join\(os\.tmpdir\(\), "refract-test-library"\);/);
  assert.match(src, /process\.env\.REFRACT_LIBRARY_DIR = mirror;/, "the service's folder is the mirror");
  assert.doesNotMatch(src, /REFRACT_LIBRARY_DIR = real/);
  assert.match(src, /for \(const f of \["library\.json", "playlists\.json", "scores\.json"\]\)/, "the list, the playlists and the best runs, and only they, are copied");
  assert.doesNotMatch(src, /copyFileSync\([^)]*queue/, "the real queue is never read or copied");
  assert.match(src, /fs\.rmSync\(path\.join\(mirror, "queue\.json"\), \{ force: true \}\);/, "the mirror starts with no queue");
  assert.equal(src.split("rmSync(").length, 2, "one removal in the whole script: that file");
  assert.doesNotMatch(src, /recursive: true \}\)[^;]*rm|rmSync\([^)]*recursive|rmdirSync|unlinkSync/, "no folder is ever removed: a link to the real maps is left in place");
  assert.match(src, /fs\.symlinkSync\(realMaps, maps, "junction"\)/);
  assert.match(src, /process\.env\.REFRACT_ANALYZE = `\$\{process\.execPath\}\|-e\|process\.exit\(1\)`;/, "an import fails at once: no analysis is run");
  // the service does read its folder from that word, and its queue from that folder
  assert.match(read("server/paths.ts"), /const libraryDir = env\.REFRACT_LIBRARY_DIR \|\|/);
  assert.match(read("server/importer.ts"), /this\.file = path\.join\(opts\.dir, "queue\.json"\);/);
  assert.match(read("server/service.ts"), /if \(env\.REFRACT_ANALYZE\) return uvAnalyzer\(paths\.analysisDir, env\.REFRACT_ANALYZE\.split\("\|"\), more\);/);
});

test("the show's edges are smoothed unless asked not to (the owner, 2026-11-20: \"we definitely want edge smoothing on by default if we can afford it\"): `aa=0` is without, `post=off` (the signed-off look) is without unless `aa=1` asks; the props page and the band page smooth theirs too", () => {
  const main = read("src/main.ts");
  assert.match(main, /const smooth = params\.get\("aa"\) \? params\.get\("aa"\) === "1" : params\.get\("post"\) !== "off";/);
  assert.match(main, /new WebGPURenderer\(\{ canvas, antialias: smooth,/);
  assert.match(read("src/props-page.ts"), /aa: flag\("aa", true\)/);
  assert.match(read("props.html"), /<input id="aa" type="checkbox" checked \/>/);
  assert.match(read("src/band-page.ts"), /picture\.build\(params\.get\("aa"\) !== "0"\);/);
  assert.match(read("src/page-stage.ts"), /\{ samples: aa \? 4 : 0 \}/);
});

test("the drummer's page draws the show's drummer (the owner's list, 2026-11-20: \"fixing spikes and stuff, like the drummer page\"): the rebuilt kit unless `&detail=0`, the rebuilt player unless `&people=0`, in the show's light and picture, none of three's own lamps left", () => {
  const page = read("src/drummer-page.ts");
  assert.match(page, /const rebuilt = M \? buildKitDetail\(M, \{ flash: true \}\) : null;\nif \(rebuilt\) rugShadows\(tex!\.rug, rebuilt\.shadows\);\nconst kit = rebuilt \?\? buildKit\(setMats, \{ flash: true \}\);/);
  assert.match(page, /const detail = params\.get\("detail"\) !== "0", people = params\.get\("people"\) !== "0";/);
  assert.match(page, /\? buildFigureDetail\(personMaterials\(lights, room, coloursOf\(ch\.tone, ch\.hairTone, CLOTHES\.drums\[0\], ch\.fem, null, ch\.outfit\), new Map\(\), shadows\), personLook\("drums", ch\)\)\n\s*: buildFigure\(litBandMaterials\(lights, setMats, 0\.85, shadows\)\.figure\("drums"\), \{ stick: BODY\.stick, look: \{ hair: ch\.hair \} \}\);/);
  assert.match(page, /const seed = Number\(params\.get\("seed"\)\) \|\| 1, drawn = characterOf\(seed, "drums"\);/);
  // (what they wear: their own outfit, plain with `&wardrobe=0`, what is named with `&wear=`)
  assert.match(page, /const ch = \{ \.\.\.drawn, outfit: params\.get\("wear"\) !== null \? outfitAsked\(params\.get\("wear"\)!\) : params\.get\("wardrobe"\) !== "0" \? drawn\.outfit : PLAIN_OUTFIT \};/);
  // the show's light (its buffer, under the page's lamps) and its picture
  assert.match(page, /const lights = new LightBuffer\(\), room = newRoom\(\);\nwriteLamps\(lights, room, DRUM_LAMPS\);/);
  assert.match(page, /const picture = pagePicture\(renderer, scene, camera\);\npicture\.build\(params\.get\("aa"\) !== "0"\);/);
  assert.match(page, /draw\(pose, \(\$<HTMLInputElement>\("flash"\)\)\.checked, t\);\n[^\n]*\n[^\n]*\n\s*cast\(\);\n\s*picture\.render\(\);/);
  assert.doesNotMatch(page, /SpotLight|DirectionalLight|MeshStandardMaterial\b|renderer\.render\(scene, camera\)/);
  // the player is drawn at the song's time (their hair moves by it), the hits flashed by each head's own light
  assert.match(page, /figure\.draw\(p as unknown as FigurePose, t\);/);
  assert.match(page, /for \(const \[piece, u\] of flashOf\) u\.value = flashOn \? \(p\.struck\[piece as "snare"\] \?\? 0\) \* 2 : 0;/);
});
