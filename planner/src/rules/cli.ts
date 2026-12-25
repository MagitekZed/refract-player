// The rules' command line.
//   node src/rules/cli.ts <slug>                    the plan for a song (its passages, treatments, layers, budget)
//   node src/rules/cli.ts <slug> --seed 7           ... with another seed (the track's hash by default)
//   node src/rules/cli.ts <slug> --out <file>       ... and the generated sheet written to a file (for the bench)
//   node src/rules/cli.ts <slug> --stdout           only the sheet, as JSON on stdout (the rig's dev server calls this)
//   node src/rules/cli.ts <slug> --no-cover         ... as for a track without album art (the work dir's cover.png is otherwise read)
//   node src/rules/cli.ts <slug> --no-size          ... without the size rules (size.ts): the show as it was before them, for a comparison
//   node src/rules/cli.ts <slug> --no-line          ... a fast part as before 2026-11-12: every note a stab on its own beam (Song.line)
//   node src/rules/cli.ts <slug> --no-figures       ... as the line alone wrote it, before the figures of 2026-11-12 (Song.figures)
//   node src/rules/cli.ts <slug> --no-dials         ... without the dials' cues (rules/dials.ts): the haze by its look, one grade for the song
//   node src/rules/cli.ts <slug> --no-vocals        ... without the vocal designs (rules/vocals.ts): a quiet song's choruses with their look's own lasers
//   node src/rules/cli.ts <slug> --no-steps         ... without the passage steps (rules/steps.ts): a still song's band stretch at the song's class
//   node src/rules/cli.ts <slug> --no-cuts          ... without the cuts on the music (rules/cuts.ts): every cut on the grid's bar line
//   node src/rules/cli.ts <slug> --no-shots         ... the camera as before the band's shots (rules/shots.ts): no band shots, no side, aerial or reverse turns, no wide floor
//   node src/rules/cli.ts <slug> --no-holds         ... the camera as before the cap on one shot (library/emit.ts HOLD): a long hold unbroken, a cut to the shot in force hard
//   node src/rules/cli.ts <slug> --no-patterns      ... without the note patterns (reading/playing.ts): every part as the figures play it
//   node src/rules/cli.ts <slug> --no-voiceline | --no-contour | --no-stepline | --no-phrases | --no-lean | --no-petals | --no-breath | --no-heard | --no-slide | --no-picking
//                                                   ... without that move of the motion pass of 2026-11-21 (library/types.ts MOVES)
//   node src/rules/cli.ts <slug> --no-band          ... without the band (rules/band.ts): a bare stage
//   node src/rules/cli.ts <slug> --no-carry         ... the map as the analysis left it (kit-carry.ts): no kit carried through its gaps
//   node src/rules/cli.ts <slug> --no-licks         ... without the licks' statements (rules/licks.ts): a lick's bars as their passage has them
//   node src/rules/cli.ts <slug> --no-beams         ... without the beam designs (rules/beams.ts): the beams where their looks have them throughout
//   node src/rules/cli.ts <slug> --no-rock          ... the song's class without the rock rule (reading/energy.ts): a rock song the score calls slow is slow
//   node src/rules/cli.ts <slug> --no-arrivals      ... a long climb whole, the section the band lands on with it (reading/sections.ts): one build to its end
//   node src/rules/cli.ts <slug> --no-drive         ... the camera without the tighter hold where the band drives (library/emit.ts DRIVE)
//   node src/rules/cli.ts <slug> --no-handover      ... the lead never handed over: one lead for the whole song (reading/handover.ts)
//   node src/rules/cli.ts <slug> --no-drums         ... the shows on the kick as before: no march on the toms where they carry the groove (rules/drums.ts)
//   node src/rules/cli.ts <slug> --no-held          ... every break its own passage as before: a breath or a glimmer where the music holds through it (rules/passages.ts)
//   node src/rules/cli.ts <slug> --no-singer        ... the singer over the drums before the band's arrival read as the intro, as before (reading/sections.ts SINGER)
//   node src/rules/cli.ts <slug> --no-ending        ... a climb into the band's landing dropped, the climax the last chorus however loud the end (sections.ts climbs, camera.ts ENDING)
//   node src/rules/cli.ts <slug> --no-burst         ... every short voiceless stretch of a sung song a breakdown, however loud (reading/sections.ts BURST)
//   node src/rules/cli.ts <slug> --no-singershot    ... the band's shots by their ranks alone, no shot of its own for a singer who had none (rules/shots.ts)
//   node src/rules/cli.ts <slug> --no-bandlight     ... the band's follow spots as the rig drove them: a fifth of their light, dimmed with the room (rules/band-light.ts)
//   node src/rules/cli.ts <slug> --no-audience      ... no crowd energy: the rig moves the crowd from the map's loudness, as before (rules/crowd.ts)
//   node src/rules/cli.ts <slug> --no-phones        ... no phones (or lighters) held up in a still or slow song's choruses (rules/crowd.ts PHONES)
//   node src/rules/cli.ts <slug> --no-rests         ... every follow without its stand-ins: a light that follows a part dark or still through its rests (rules/rests.ts)
//   node src/rules/cli.ts <slug> --no-travel        ... the camera as before 2026-11-21: no still picture travelling, the caps on one shot 45/36/30 s (library/emit.ts STILL, HOLD_BEFORE)
//   node src/rules/cli.ts <slug> --no-returns       ... a cutaway cut back to the shot it left, as before 2026-11-21 (library/emit.ts RETURNS)
//   node src/rules/cli.ts <slug> --no-reveal | --no-snap  ... no reveal after a drop lands (library/emit.ts REVEAL); no pit shot over a build's last bars (rules/shots.ts SHOTS.snap)
//   node src/rules/cli.ts <slug> --no-corners       ... no shot from the balcony's corners (library/emit.ts WIDE, CORNERS)
//   node src/rules/cli.ts <slug> --no-glimpses      ... no glimpse of the band (rules/shots.ts, moment 8)
//   node src/rules/cli.ts <slug> --no-fills         ... without the fills (reading/solos.ts): the licks alone, a fill's bar as its passage has it
//   node src/rules/cli.ts <slug> --map <file>       ... from a song map outside the repo's maps/ (the player's library keeps its own)
//   node src/rules/cli.ts --judge [--write]         the automatic judge over every analysed track (judge.ts)
import fs from "node:fs";
import path from "node:path";
import { loadMap, REPO } from "../reading/keys.ts";
import { generateShow } from "./index.ts";
import { hasCover } from "../library/cover.ts";

const args = process.argv.slice(2);
const flag = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const seedArg = flag("--seed");
const seed = seedArg !== undefined && seedArg !== "" ? Number(seedArg) >>> 0 : undefined;

if (args.includes("--judge")) {
  const { judgeAll, formatJudge } = await import("./judge.ts");
  const report = await judgeAll();
  console.log(formatJudge(report));
  if (args.includes("--write")) {
    const file = path.join(REPO, "planner", "rules-report.json");
    fs.writeFileSync(file, JSON.stringify(report, null, 1) + "\n");
    console.log(`wrote ${path.relative(REPO, file)}`);
  }
} else {
  const slug = args.find((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--") && ["--seed", "--out", "--map"].includes(args[i - 1])));
  if (!slug) throw new Error("usage: node src/rules/cli.ts <slug> [--seed N] [--out file] [--stdout] [--map file]");
  const mapFile = flag("--map");
  if (mapFile && !fs.existsSync(mapFile)) throw new Error(`no map at ${mapFile}`);
  const map = mapFile ? (JSON.parse(fs.readFileSync(mapFile, "utf-8")) as NonNullable<ReturnType<typeof loadMap>>) : loadMap(slug);
  if (!map) throw new Error(`no maps/${slug}.json`);
  // the track's album art: whether the work dir has it (rig/scripts/covers.ts puts it there); `--no-cover` writes the
  // show as for a track without art
  const out = generateShow(map, { seed, cover: !args.includes("--no-cover") && hasCover(slug), size: !args.includes("--no-size"), line: !args.includes("--no-line"), figures: !args.includes("--no-figures"), dials: !args.includes("--no-dials"), vocals: !args.includes("--no-vocals"), rock: !args.includes("--no-rock"), arrivals: !args.includes("--no-arrivals"), fills: !args.includes("--no-fills"), beams: !args.includes("--no-beams"), licks: !args.includes("--no-licks"), steps: !args.includes("--no-steps"), cuts: !args.includes("--no-cuts"), patterns: !args.includes("--no-patterns"), carry: !args.includes("--no-carry"), band: !args.includes("--no-band"), shots: !args.includes("--no-shots"), holds: !args.includes("--no-holds"), drive: !args.includes("--no-drive"), travel: !args.includes("--no-travel"), returns: !args.includes("--no-returns"), reveal: !args.includes("--no-reveal"), snap: !args.includes("--no-snap"), corners: !args.includes("--no-corners"), glimpses: !args.includes("--no-glimpses"), rests: !args.includes("--no-rests"), handover: !args.includes("--no-handover"), bandlight: !args.includes("--no-bandlight"), drums: !args.includes("--no-drums"), held: !args.includes("--no-held"), singer: !args.includes("--no-singer"), ending: !args.includes("--no-ending"), burst: !args.includes("--no-burst"), singershot: !args.includes("--no-singershot"), voiceline: !args.includes("--no-voiceline"), contour: !args.includes("--no-contour"), stepline: !args.includes("--no-stepline"), phrases: !args.includes("--no-phrases"), lean: !args.includes("--no-lean"), petals: !args.includes("--no-petals"), breath: !args.includes("--no-breath"), heard: !args.includes("--no-heard"), slide: !args.includes("--no-slide"), picking: !args.includes("--no-picking"), audience: !args.includes("--no-audience"), phones: !args.includes("--no-phones") });
  if (args.includes("--stdout")) {
    process.stdout.write(JSON.stringify(out.sheet));
  } else {
    const { plan } = out;
    console.log(`${slug}: ${plan.song.cls}, seed ${plan.song.seed}${plan.song.cover ? ", album art" : ""}, palette ${plan.song.palette.name}, face ${plan.song.face.font.split(",")[0]}, ${plan.passages.length} passages${args.includes("--no-size") ? ", the size rules off" : `, level trusted ${plan.trust}`}`);
    plan.placements.forEach((p, i) => console.log(`  ${String(p.bar).padStart(4)} +${String(p.bars).padEnd(3)} ${p.fn.padEnd(12)} ${p.treatment.padEnd(20)} ${[...(p.layers ?? []).filter((l) => l !== "level.moments"), ...(p.vocal ? [`vocal design ${p.vocal}`] : [])].join(", ").padEnd(30)} ${plan.why[i]}`));
    if (plan.crowd) console.log(`  crowd camera: bars ${plan.crowd.bar}-${plan.crowd.bar + plan.crowd.bars - 1}`);
    const worn = (out.sheet.sections as { label: string }[]).flatMap((s) => [...s.label.matchAll(/\bbeams ([a-z]+) @(-?\d+)/g)].map((m) => `${m[1]} at bar ${m[2]}`));
    console.log(`  licks: ${plan.reading.licks.length ? plan.reading.licks.map((x) => `bars ${x.bars[0]}-${x.bars[1]} (${x.why})`).join("; ") : "none"}${args.includes("--no-licks") ? " (their statements off)" : ""}`);
    console.log(`  beam designs: ${worn.length ? worn.join(", ") : args.includes("--no-beams") ? "off" : "none (no big passage with room)"}`);
    console.log(`  budget: ${JSON.stringify(plan.budget)}`);
    console.log(`  wanted: ${JSON.stringify(plan.wanted)}`);
    console.log(`  spent:  ${JSON.stringify(out.spend)}`);
    if (out.report.length) console.log(`  binding report:\n    ${out.report.join("\n    ")}`);
    const file = flag("--out");
    if (file) { fs.writeFileSync(file, JSON.stringify(out.sheet, null, 1) + "\n"); console.log(`  wrote ${file}`); }
  }
}
