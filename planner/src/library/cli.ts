// The library's command line.
//   node src/library/cli.ts showcase amaranth          writes rig/cues/library-showcase-house.json (the reel) and prints it
//   node src/library/cli.ts showcase <slug> --out <f>  any analysed song, anywhere (--family uv --way 1: another palette)
//   node src/library/cli.ts sweeps amaranth            writes rig/cues/library-sweeps-house.json (the sweep tour)
//   node src/library/cli.ts drops amaranth             writes rig/cues/library-drops-house.json (the drop tour)
//   node src/library/cli.ts develop                    writes rig/cues/library-develop-house.json (the development tour, Children)
//   node src/library/cli.ts emitters amaranth          writes rig/cues/library-emitters-house.json (the new emitters and the big designs)
//   node src/library/cli.ts down amaranth              writes rig/cues/library-down-house.json (the centre row pointing down)
//   node src/library/cli.ts vocals someone-like-you    writes rig/cues/library-vocals-house.json (the vocal designs)
//   node src/library/cli.ts beams amaranth             writes rig/cues/library-beams-house.json (the beams' aims and designs)
//   node src/library/cli.ts walls one                  writes rig/cues/library-walls-house.json (the wall tour: the third set and the album art)
//   node src/library/cli.ts express sk8er-boi          one target song re-expressed from its answer key, printed
//   node src/library/cli.ts catalogue                  every entry with its tags and where it came from
//   node src/library/cli.ts palettes blackstar         the generated shows' drawn palettes for 48 seeds (the track's own first)
//                                [--from 1] [--n 48] [--stdout]   ... from seed 1; --stdout as JSON (rig/palettes.html)
//                                [--map <file>]                   ... from a song map outside the repo's maps/ (the player's library keeps its own)
import fs from "node:fs";
import path from "node:path";
import { loadMap, REPO } from "../reading/keys.ts";
import { readSong } from "../reading/index.ts";
import { TREATMENTS, LOOKS, PROGRAMMES, FORMATIONS, WALLS, writeShow } from "./index.ts";
import { showcaseSheet, sweepTourSheet, dropTourSheet, developTourSheet, emittersTourSheet, centreDownTourSheet, vocalTourSheet, beamTourSheet } from "./showcase.ts";
import { expressTarget } from "./coverage.ts";
import { wallTourSheet } from "./walltour.ts";
import { GENERATED, familyShares, keyOdds, type Family } from "./palette.ts";
import { songOf } from "./song.ts";

const args = process.argv.slice(2);
const [cmd, slug, ...rest] = args;
const flag = (k: string) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : undefined; };
const seed = flag("--seed") !== undefined ? Number(flag("--seed")) : undefined;

if (cmd === "showcase") {
  const map = loadMap(slug ?? "amaranth");
  if (!map) throw new Error(`no maps/${slug}.json`);
  const family = flag("--family") as Family | undefined, way = flag("--way") !== undefined ? Number(flag("--way")) : undefined;
  const out = showcaseSheet(map, readSong(map), seed, family || way !== undefined ? { family, way } : undefined);
  const file = flag("--out") ?? path.join(REPO, "rig", "cues", `library-showcase${slug && slug !== "amaranth" ? `-${slug}` : ""}-house.json`);
  fs.writeFileSync(file, JSON.stringify(out.sheet, null, 1) + "\n");
  console.log(`${path.relative(REPO, file)}: ${out.reel.placements.length} passages over ${map.track.slug} (${out.song.cls}, palette ${out.song.palette.name}, face ${out.song.face.font.split(",")[0]})`);
  for (const p of out.reel.placements) console.log(`  bar ${String(p.bar).padStart(3)} +${String(p.bars).padEnd(3)} ${p.fn.padEnd(12)} ${p.treatment.padEnd(22)} ${p.cls}${p.layers?.length ? `  + ${p.layers.join(", ")}` : ""}`);
  console.log(`not shown: ${out.reel.unshown.join(", ") || "none"}`);
  console.log(`ledger: ${JSON.stringify(out.spend)}`);
  if (out.report.length) console.log(`binding report:\n  ${out.report.join("\n  ")}`);
} else if (cmd === "sweeps") {
  const map = loadMap(slug ?? "amaranth");
  if (!map) throw new Error(`no maps/${slug}.json`);
  const out = sweepTourSheet(map, readSong(map), seed);
  const file = flag("--out") ?? path.join(REPO, "rig", "cues", `library-sweeps${slug && slug !== "amaranth" ? `-${slug}` : ""}-house.json`);
  fs.writeFileSync(file, JSON.stringify(out.sheet, null, 1) + "\n");
  console.log(`${path.relative(REPO, file)}: ${out.shown.join(", ")} over ${map.track.slug} (${out.song.cls})`);
  for (const s of out.sheet.sections as { bar: number; bars: number; label: string }[]) console.log(`  bar ${String(s.bar).padStart(3)} +${s.bars}  ${s.label}`);
  if (out.report.length) console.log(`binding report:\n  ${out.report.join("\n  ")}`);
} else if (cmd === "drops") {
  const map = loadMap(slug ?? "amaranth");
  if (!map) throw new Error(`no maps/${slug}.json`);
  const out = dropTourSheet(map, readSong(map), seed);
  const file = flag("--out") ?? path.join(REPO, "rig", "cues", `library-drops${slug && slug !== "amaranth" ? `-${slug}` : ""}-house.json`);
  fs.writeFileSync(file, JSON.stringify(out.sheet, null, 1) + "\n");
  console.log(`${path.relative(REPO, file)}: ${out.shown.join(", ")} over ${map.track.slug} (${out.song.cls})`);
  for (const s of out.sheet.sections as { bar: number; bars: number; label: string }[]) console.log(`  bar ${String(s.bar).padStart(3)} +${s.bars}  ${s.label}`);
  if (out.report.length) console.log(`binding report:\n  ${out.report.join("\n  ")}`);
} else if (cmd === "emitters") {
  const map = loadMap(slug ?? "amaranth");
  if (!map) throw new Error(`no maps/${slug}.json`);
  const out = emittersTourSheet(map, readSong(map), seed);
  const file = flag("--out") ?? path.join(REPO, "rig", "cues", `library-emitters${slug && slug !== "amaranth" ? `-${slug}` : ""}-house.json`);
  fs.writeFileSync(file, JSON.stringify(out.sheet, null, 1) + "\n");
  console.log(`${path.relative(REPO, file)}: ${out.shown.join(", ")} over ${map.track.slug} (${out.song.cls})`);
  for (const s of out.sheet.sections as { bar: number; bars: number; label: string }[]) console.log(`  bar ${String(s.bar).padStart(3)} +${s.bars}  ${s.label}`);
  if (out.report.length) console.log(`binding report:\n  ${out.report.join("\n  ")}`);
} else if (cmd === "down") {
  const map = loadMap(slug ?? "amaranth");
  if (!map) throw new Error(`no maps/${slug}.json`);
  const out = centreDownTourSheet(map, readSong(map), seed);
  const file = flag("--out") ?? path.join(REPO, "rig", "cues", `library-down${slug && slug !== "amaranth" ? `-${slug}` : ""}-house.json`);
  fs.writeFileSync(file, JSON.stringify(out.sheet, null, 1) + "\n");
  console.log(`${path.relative(REPO, file)}: ${out.shown.join(", ")} over ${map.track.slug} (${out.song.cls})`);
  for (const s of out.sheet.sections as { bar: number; bars: number; label: string }[]) console.log(`  bar ${String(s.bar).padStart(3)} +${s.bars}  ${s.label}`);
  if (out.report.length) console.log(`binding report:\n  ${out.report.join("\n  ")}`);
} else if (cmd === "vocals") {
  const map = loadMap(slug ?? "someone-like-you");
  if (!map) throw new Error(`no maps/${slug}.json`);
  const out = vocalTourSheet(map, readSong(map), seed);
  const file = flag("--out") ?? path.join(REPO, "rig", "cues", `library-vocals${slug && slug !== "someone-like-you" ? `-${slug}` : ""}-house.json`);
  fs.writeFileSync(file, JSON.stringify(out.sheet, null, 1) + "\n");
  console.log(`${path.relative(REPO, file)}: ${out.shown.join(", ")} over ${map.track.slug} (${out.song.cls})`);
  for (const s of out.sheet.sections as { bar: number; bars: number; label: string }[]) console.log(`  bar ${String(s.bar).padStart(3)} +${s.bars}  ${s.label.slice(0, 150)}`);
  if (out.report.length) console.log(`binding report:\n  ${out.report.join("\n  ")}`);
} else if (cmd === "beams") {
  const map = loadMap(slug ?? "amaranth");
  if (!map) throw new Error(`no maps/${slug}.json`);
  const out = beamTourSheet(map, readSong(map), seed);
  const file = flag("--out") ?? path.join(REPO, "rig", "cues", `library-beams${slug && slug !== "amaranth" ? `-${slug}` : ""}-house.json`);
  fs.writeFileSync(file, JSON.stringify(out.sheet, null, 1) + "\n");
  console.log(`${path.relative(REPO, file)}: ${out.shown.join(", ")} over ${map.track.slug} (${out.song.cls})`);
  for (const s of out.sheet.sections as { bar: number; bars: number; label: string }[]) console.log(`  bar ${String(s.bar).padStart(3)} +${s.bars}  ${s.label.slice(0, 170)}`);
  if (out.missed.length) console.log(`not placed:\n  ${out.missed.join("\n  ")}`);
  if (out.report.length) console.log(`binding report:\n  ${out.report.join("\n  ")}`);
} else if (cmd === "develop") {
  const out = developTourSheet(slug ?? "children");
  const file = flag("--out") ?? path.join(REPO, "rig", "cues", `library-develop${slug && slug !== "children" ? `-${slug}` : ""}-house.json`);
  fs.writeFileSync(file, JSON.stringify(out.sheet, null, 1) + "\n");
  console.log(`${path.relative(REPO, file)}: ${out.placements.length} passages (${out.song.cls})`);
  for (const s of out.sheet.sections as { bar: number; bars: number; label: string }[]) console.log(`  bar ${String(s.bar).padStart(3)} +${s.bars}  ${s.label}`);
  if (out.report.length) console.log(`binding report:\n  ${out.report.join("\n  ")}`);
} else if (cmd === "walls") {
  const map = loadMap(slug ?? "one");
  if (!map) throw new Error(`no maps/${slug}.json`);
  const out = wallTourSheet(map, readSong(map), { seed });
  const file = flag("--out") ?? path.join(REPO, "rig", "cues", `library-walls${slug && slug !== "one" ? `-${slug}` : ""}-house.json`);
  fs.writeFileSync(file, JSON.stringify(out.sheet, null, 1) + "\n");
  console.log(`${path.relative(REPO, file)}: ${out.shown.length} stops over ${map.track.slug} (${out.song.cls}, palette ${out.song.palette.name}, face ${out.song.face.font.split(",")[0]})`);
  for (const s of out.sheet.sections as { bar: number; bars: number; label: string }[]) console.log(`  bar ${String(s.bar).padStart(3)} +${s.bars}  ${s.label}`);
  if (out.unplaced.length) console.log(`not placed: ${out.unplaced.join(", ")}`);
} else if (cmd === "express") {
  const e = expressTarget(slug);
  const out = writeShow(e.map, e.reading, e.placements, { cls: e.cls, seed });
  if (flag("--out")) fs.writeFileSync(flag("--out")!, JSON.stringify(out.sheet, null, 1) + "\n");
  for (const p of e.placements) console.log(`  bar ${String(p.bar).padStart(3)} +${String(p.bars).padEnd(3)} ${p.fn.padEnd(12)} ${p.treatment.padEnd(22)}${p.layers?.length ? `  + ${p.layers.join(", ")}` : ""}`);
  if (e.unexpressed.length) console.log(`unexpressed: ${e.unexpressed.join("; ")}`);
  if (out.report.length) console.log(`binding report:\n  ${out.report.join("\n  ")}`);
} else if (cmd === "catalogue") {
  const from = (f: { sheet: string; looks?: string[]; programmes?: string[] }[]) => f.map((x) => `${x.sheet}${x.looks?.length ? ` [${x.looks.join(", ")}]` : ""}${x.programmes?.length ? ` (${x.programmes.slice(0, 4).join(", ")}${x.programmes.length > 4 ? ", ..." : ""})` : ""}`).join("; ");
  console.log(`TREATMENTS (${TREATMENTS.length})`);
  for (const t of TREATMENTS) console.log(`  ${t.id.padEnd(22)} ${t.kind.padEnd(8)} ${t.tags.classes.join("/").padEnd(28)} ${(t.tags.fns ?? []).join("/")}${t.tags.needs?.length ? `  needs ${t.tags.needs.join(", ")}` : ""}\n      ${t.tags.note}\n      from ${from(t.tags.from)}`);
  console.log(`\nLOOKS (${LOOKS.length})`);
  for (const l of LOOKS) console.log(`  ${l.id.padEnd(18)} ${l.kind.padEnd(6)} ${l.tags.classes.join("/").padEnd(28)} ${(l.tags.fns ?? []).join("/")}  from ${from(l.tags.from)}`);
  console.log(`\nPROGRAMMES (${PROGRAMMES.length})`);
  for (const p of PROGRAMMES) console.log(`  ${p.id.padEnd(16)} ${p.family.padEnd(10)} on ${p.on.join("/").padEnd(14)} ${p.tags.classes.join("/")}`);
  console.log(`\nFORMATIONS (${Object.keys(FORMATIONS).length}): ${Object.keys(FORMATIONS).join(", ")}`);
  console.log(`WALLS (${Object.keys(WALLS).length}): ${Object.keys(WALLS).join(", ")}`);
} else if (cmd === "palettes") {
  // the palettes the generated shows wear for a run of seeds, the track's own first (rig/palettes.html shows them)
  const mapFile = flag("--map");
  if (mapFile && !fs.existsSync(mapFile)) throw new Error(`no map at ${mapFile}`);
  const map = mapFile ? (JSON.parse(fs.readFileSync(mapFile, "utf-8")) as NonNullable<ReturnType<typeof loadMap>>) : loadMap(slug ?? "blackstar");
  if (!map) throw new Error(`no maps/${slug}.json`);
  const reading = readSong(map);
  const own = songOf(map, reading, { palette: GENERATED });
  const from = Number(flag("--from") ?? 1), n = Math.max(1, Math.min(240, Number(flag("--n") ?? 48)));
  const seeds = [own.seed, ...Array.from({ length: n - 1 }, (_, i) => from + i)];
  // a few of the library's looks, for the pairs a song's looks wear
  const looks = ["strip", "silhouette", "groove", "chorus-full", "lift", "drop", "night", "lead-out"];
  const rows = seeds.map((seed, i) => {
    const p = songOf(map, reading, { seed, palette: GENERATED }).palette;
    return { seed, own: i === 0, name: p.name, drawn: p.drawn ?? null, family: p.family ?? null, variety: p.variety, hues: p.hues, night: p.base.night, accent: p.base.accent, looks: looks.map((id) => { const s = p.scene(id, "mid"); return [s.primary, s.secondary]; }) };
  });
  const { shares, total, vetoed } = familyShares(own.tags);
  const out = { track: map.track.slug, title: (map.track as { title?: string }).title ?? map.track.slug, cls: own.cls, shares, total, vetoed, keyOdds: keyOdds(own.tags).map((x) => Math.round(x * 1e5) / 1e5), looks, rows };
  if (args.includes("--stdout")) process.stdout.write(JSON.stringify(out));
  else {
    console.log(`${out.track} (${out.cls}): families ${Object.entries(shares).filter(([, v]) => v > 0.01).sort((a, b) => b[1] - a[1]).map(([f, v]) => `${f} ${v.toFixed(2)}`).join(", ")}${vetoed.length ? `; ruled out ${vetoed.join(", ")}` : ""}`);
    for (const r of rows) console.log(`  seed ${String(r.seed).padStart(10)}${r.own ? " (own)" : "      "} ${r.name.padEnd(40)} ${r.hues.join(" ")}  night ${r.night}`);
  }
} else {
  console.log("usage: node src/library/cli.ts showcase [slug] [--seed n] [--out file] | sweeps [slug] | drops [slug] | develop [slug] | emitters [slug] | down [slug] | walls [slug] | express <slug> | catalogue | palettes [slug] [--from n] [--n 48] [--stdout]");
}
