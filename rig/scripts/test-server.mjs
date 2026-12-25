// A second dev server of the rig, for looking at a change without the owner's own player running (port 5194; the
// owner's is 5191): the same pages on the same checkout, with the owner's whole library to play, and no way to touch
// that library or an import of theirs.
//
//   node rig/scripts/test-server.mjs          (TEST_PORT=<n> another port)
//
// The player's service keeps its state in the library's folder, and at its start reads the import queue there, marks
// a running import interrupted and stops its process (server/importer.ts): a second server on the real folder would
// stop the owner's import. So this one is given a mirror of it (REFRACT_LIBRARY_DIR):
//   - the list of tracks, the playlists and the game's best runs as they are now, copied (what the test player changes stays in the mirror;
//     a track imported since shows after the next start);
//   - no queue: nothing of an import is known here, so nothing can be interrupted;
//   - the maps through a link to the real folder (the server only reads them; where a link cannot be made, a copy);
//   - an import asked of the test player fails at once without running the analysis (REFRACT_ANALYZE: a stand-in that
//     exits), so it never takes the GPU or writes a map.
// The audio and the covers come from the analysis's work dir as ever, read only.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url)), rig = path.resolve(here, ".."), repo = path.resolve(rig, "..");
const PORT = Number(process.env.TEST_PORT ?? 5194);

/** The owner's library, where the player's own server finds it (server/paths.ts): the work dir's `library`. */
function realLibrary() {
  if (process.env.REFRACT_WORK_DIR) return path.join(process.env.REFRACT_WORK_DIR, "library");
  for (const d of ["analysis", "pilot"]) for (const p of [path.join(repo, d, "tracks.local.json"), path.join(repo, "..", "..", "..", d, "tracks.local.json")]) {
    if (!fs.existsSync(p)) continue;
    try { const cfg = JSON.parse(fs.readFileSync(p, "utf-8")); return cfg?.work_dir ? path.join(cfg.work_dir, "library") : null; } catch { return null; }
  }
  return null;
}

const real = realLibrary(), mirror = path.join(os.tmpdir(), "refract-test-library");
fs.mkdirSync(mirror, { recursive: true });
let tracks = 0;
for (const f of ["library.json", "playlists.json", "scores.json"]) {
  const src = real ? path.join(real, f) : null;
  if (src && fs.existsSync(src)) fs.copyFileSync(src, path.join(mirror, f));
}
try { tracks = (JSON.parse(fs.readFileSync(path.join(mirror, "library.json"), "utf-8")).tracks ?? []).length; } catch { /* no list: an empty library */ }
// (a plain file of the mirror's own; the real queue is never opened)
fs.rmSync(path.join(mirror, "queue.json"), { force: true });

// the maps: a link to the real folder, made once and left in place (it is never deleted through: nothing here removes
// a folder); a copy where the drive will not take a link
const maps = path.join(mirror, "maps"), realMaps = real ? path.join(real, "maps") : null;
let how = "no maps";
if (realMaps && fs.existsSync(realMaps)) {
  let st = null;
  try { st = fs.lstatSync(maps); } catch { /* not there yet */ }
  if (st?.isSymbolicLink()) how = "linked";
  else if (!st) { try { fs.symlinkSync(realMaps, maps, "junction"); how = "linked"; } catch { fs.cpSync(realMaps, maps, { recursive: true }); how = "copied"; } }
  else { fs.cpSync(realMaps, maps, { recursive: true }); how = "copied"; }
}

process.env.REFRACT_LIBRARY_DIR = mirror;
process.env.REFRACT_ANALYZE = `${process.execPath}|-e|process.exit(1)`;
process.chdir(rig);
const { createServer } = await import(pathToFileURL(path.join(rig, "node_modules/vite/dist/node/index.js")).href);
const server = await createServer({ root: rig, server: { port: PORT, strictPort: true } });
await server.listen();
server.printUrls();
console.log(`test server: ${tracks} tracks mirrored from ${real ?? "(no library found)"} into ${mirror} (maps ${how}); imports are off`);
