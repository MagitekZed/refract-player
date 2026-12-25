// Plan a track: node planner/src/cli.ts <slug> [--seed N] [--out file]   (or npx tsx, same arguments)
// Reads maps/<slug>.json from the repo, writes maps/<slug>.cues.json, prints what the layers did.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { plan } from "./plan.ts";
import { GateError } from "./gates.ts";
import { serializeSheet } from "./serialize.ts";
import type { SongMap } from "./map.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..", "..");

function usage(): never {
  console.error("usage: node planner/src/cli.ts <slug> [--seed N] [--out file]");
  process.exit(2);
}

const args = process.argv.slice(2);
let slug: string | undefined;
let seed = 0;
let out: string | undefined;
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--seed") seed = Number(args[++i]);
  else if (a === "--out") out = args[++i];
  else if (a.startsWith("-")) usage();
  else slug = a;
}
if (!slug || !Number.isFinite(seed)) usage();

const mapPath = path.join(repo, "maps", `${slug}.json`);
if (!fs.existsSync(mapPath)) { console.error(`no map at ${mapPath}`); process.exit(1); }
const map = JSON.parse(fs.readFileSync(mapPath, "utf-8")) as SongMap;

try {
  const sheet = plan(map, seed);
  const target = out ? path.resolve(out) : path.join(repo, "maps", `${slug}.cues.json`);
  fs.writeFileSync(target, serializeSheet(sheet), "utf-8");
  const byLayer: Record<string, number> = {};
  const byAction: Record<string, number> = {};
  for (const c of sheet.cues) { byLayer[c.layer ?? "?"] = (byLayer[c.layer ?? "?"] ?? 0) + 1; byAction[c.action] = (byAction[c.action] ?? 0) + 1; }
  console.log(`${map.track.title}: bars ${sheet.bars[0]}-${sheet.bars[1]}, seed ${seed}`);
  console.log(`  ${sheet.cues.length} cues (${Object.entries(byLayer).map(([k, n]) => `${k} ${n}`).join(", ")}), ${sheet.camera.length} camera cues, ${sheet.looks.length} looks`);
  console.log(`  actions: ${Object.entries(byAction).map(([k, n]) => `${k} ${n}`).join(", ")}`);
  for (const l of sheet.looks) {
    console.log(`  ${String(l.section).padStart(2)} ${l.label.padEnd(10)} ${(l.identity ?? "-").padEnd(2)} bars ${String(l.bar_start).padStart(3)}-${String(l.bar_end).padEnd(3)} w ${l.weight.toFixed(2)} ${l.still ? "still " : l.slow ? "slow  " : "      "} ${l.family.padEnd(8)} v${l.variant} [${l.elements.join(" ")}] +${l.introductions.length} ~${l.variations.length} cam ${l.camera}`);
  }
  for (const w of sheet.warnings) console.log(`  warning: ${w}`);
  console.log(`wrote ${path.relative(repo, target)}`);
} catch (e) {
  if (e instanceof GateError) { console.error(`planner output failed its gates for ${slug}:\n${e.message}`); process.exit(1); }
  throw e;
}
