// The song reading from the command line.
//   node src/read.ts <slug>              the reading of maps/<slug>.json, section by section
//   node src/read.ts <slug> --json       the whole reading as JSON
//   node src/read.ts --score             the reading of the six target shows against their answer keys
//   node src/read.ts --score --write     ... and record the scores (planner/answer-keys/scores.json), which the
//                                        tests hold from regressing
import fs from "node:fs";
import path from "node:path";
import { readSong } from "./reading/index.ts";
import { scoreNotes, scoreReading, type Scores } from "./reading/score.ts";
import { KEYED, KEY_DIR, loadKey, loadMap, loadNotes } from "./reading/keys.ts";

const args = process.argv.slice(2);
const pct = (x: number) => `${Math.round(x * 100)}`.padStart(3);

if (args.includes("--score")) {
  const all: Scores[] = [];
  for (const slug of KEYED) {
    const map = loadMap(slug);
    if (!map) { console.log(`${slug}: no map`); continue; }
    const { key, clock } = loadKey(slug);
    all.push(scoreReading(readSong(map), key, clock(map), map));
  }
  const head = "song                 bound  fn  class  drops builds holes lead leads voice untr  ret phrases solos | overall";
  console.log(head);
  for (const s of all) {
    console.log(`${s.slug.padEnd(20)} ${pct(s.boundaries.f1)}  ${pct(s.functions.bySection)}  ${s.class.read.padEnd(7)} ${pct(s.drops.f1)}   ${pct(s.builds.f1)}   ${pct(s.holes.f1)}  ${s.lead.lane ? " ok" : " no"}  ${pct(s.lead.leads)}  ${pct(s.voice.f1)}  ${pct(s.untrusted.f1)}  ${pct(s.returns.f1)}   ${pct(s.phrases.recall)}   ${pct(s.solos.f1)}  |  ${pct(s.overall)}`);
  }
  const avg = (sel: (s: Scores) => number) => all.reduce((a, s) => a + sel(s), 0) / all.length;
  console.log(`${"mean".padEnd(20)} ${pct(avg((s) => s.boundaries.f1))}  ${pct(avg((s) => s.functions.bySection))}  ${pct(avg((s) => s.class.score))}%    ${pct(avg((s) => s.drops.f1))}   ${pct(avg((s) => s.builds.f1))}   ${pct(avg((s) => s.holes.f1))}  ${pct(avg((s) => s.lead.lane))}  ${pct(avg((s) => s.lead.leads))}  ${pct(avg((s) => s.voice.f1))}  ${pct(avg((s) => s.untrusted.f1))}  ${pct(avg((s) => s.returns.f1))}   ${pct(avg((s) => s.phrases.recall))}   ${pct(avg((s) => s.solos.f1))}  |  ${pct(avg((s) => s.overall))}`);
  // the owner's notes on the unseen tracks (planner/answer-keys/owner-notes.json)
  const notes = loadNotes();
  const noted = [...new Set(notes.map((n) => n.slug))];
  const results = noted.flatMap((slug) => { const map = loadMap(slug); return map ? scoreNotes(readSong(map), notes) : []; });
  const right = results.reduce((a, r) => a + r.right * (r.note.bars[1] - r.note.bars[0] + 1), 0), barsN = results.reduce((a, r) => a + r.note.bars[1] - r.note.bars[0] + 1, 0);
  console.log(`owner's notes: ${pct(barsN ? right / barsN : 1)} % of the noted bars read right (${results.filter((r) => r.right >= 0.5).length} of ${results.length} notes)`);
  if (args.includes("--verbose") || args.includes("--notes")) for (const r of results) console.log(`  ${r.note.slug} ${r.note.bars[0]}-${r.note.bars[1]} ${r.note.fn}: ${pct(r.right)} % (read ${r.read})`);
  if (args.includes("--verbose")) for (const s of all) console.log(JSON.stringify(s));
  if (args.includes("--write")) {
    const out = path.join(KEY_DIR, "scores.json");
    fs.writeFileSync(out, JSON.stringify({ note: "written by node planner/src/read.ts --score --write; src/reading/reading.test.ts holds every number here from falling", scores: all, notes: results.map((r) => ({ slug: r.note.slug, bars: r.note.bars, fn: r.note.fn, right: r.right })) }, null, 1) + "\n");
    console.log(`wrote ${path.relative(process.cwd(), out)}`);
  }
} else {
  const slug = args.find((a) => !a.startsWith("-"));
  if (!slug) { console.error("usage: node src/read.ts <slug> [--json] | --score [--write]"); process.exit(2); }
  const map = loadMap(slug);
  if (!map) { console.error(`maps/${slug}.json not found`); process.exit(1); }
  const r = readSong(map);
  if (args.includes("--json")) { console.log(JSON.stringify(r)); process.exit(0); }
  console.log(`${r.slug}: ${r.energy.class} (${r.energy.why}); ${r.tempo} bpm`);
  console.log(`lead: ${r.lead.lane} (${r.lead.ranked.map((x) => `${x.lane} ${x.score}`).join(", ")}); voice: ${r.voice.lane ?? "none"}, ${r.voice.gaps.length} gaps`);
  console.log(`untrusted: ${r.untrusted.map((u) => `${u.bars[0]}-${u.bars[1]} ${u.reason}`).join(", ") || "none"}`);
  console.log(`drops ${r.drops.join(" ") || "-"}; builds ${r.builds.map((b) => `${b.bars[0]}-${b.bars[1]}`).join(" ") || "-"}; holes ${r.holes.join(" ") || "-"}`);
  if (r.signature) console.log(`signature candidate: ${r.signature.hits.length} hits at bars ${r.signature.hits.map((h) => h.bar).join(" ")}`);
  console.log(`solos: ${r.solos.map((s) => `${s.bars[0]}-${s.bars[1]} ${s.lane} (sure ${s.sure}; ${s.why})`).join(", ") || "none"}`);
  for (const s of r.sections) console.log(`  ${String(s.bars[0]).padStart(3)}-${String(s.bars[1]).padEnd(3)} ${s.fn.padEnd(9)} ${(s.music + (s.ret ? `+${s.ret}` : "")).padEnd(5)} ${s.lufs.toFixed(1).padStart(6)} LUFS  (map: ${s.hint})  ${s.why}`);
}
