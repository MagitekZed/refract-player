// Copy each analysed track's album art into the gitignored work dir (src/cover-source.ts): the picture embedded in the
// audio file, else Folder.jpg / cover.jpg / AlbumArt_*_Large.jpg beside it, as <work_dir>/<slug>/cover.png. Local
// files only; the art never enters git.
//   npx tsx scripts/covers.ts               every track in analysis/tracks.local.json (a cover already there is kept)
//   npx tsx scripts/covers.ts sk8er-boi     one track
//   npx tsx scripts/covers.ts --force       write them again
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extractAll, type TracksConfig } from "../src/cover-source.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..", "..");
// analysis/tracks.local.json in this checkout, else the main checkout's when this runs from a worktree
const candidates = [path.join(repo, "analysis", "tracks.local.json"), path.join(repo, "..", "..", "..", "analysis", "tracks.local.json")];
const found = candidates.find((p) => fs.existsSync(p));
if (!found) { console.error("analysis/tracks.local.json not found (copy analysis/tracks.example.json and fill in the paths)"); process.exit(1); }
const cfg = JSON.parse(fs.readFileSync(found, "utf-8")) as TracksConfig;
const args = process.argv.slice(2);
const rows = extractAll(cfg, { only: args.filter((a) => !a.startsWith("--")), force: args.includes("--force") });
for (const r of rows) console.log(`${r.slug.padEnd(24)} ${r.note.padEnd(8)} ${r.source ? `${r.source.kind.padEnd(8)} ${path.basename(r.source.file)}` : ""}${r.size ? `  ${r.size[0]}x${r.size[1]}` : ""}`);
console.log(`${rows.filter((r) => r.out).length} of ${rows.length} tracks have art (in ${cfg.work_dir})`);
