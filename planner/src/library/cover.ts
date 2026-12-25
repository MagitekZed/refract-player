// Whether a track has album art for the wall (rig/src/cover-source.ts copies it into the gitignored work dir as
// <work_dir>/<slug>/cover.png): the command lines ask, so the generated shows and the tours know; the library and the
// rules take the answer as `cover` (Song.cover) and never read the art. Tests say it outright.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { REPO } from "../reading/keys.ts";

/** analysis/tracks.local.json here, else in the main checkout when this runs from a worktree (under .claude/worktrees). */
function tracksConfig(): { work_dir?: string } | null {
  const homes = /[\\/]\.claude[\\/]worktrees[\\/][^\\/]+$/.test(path.resolve(REPO)) ? [REPO, path.join(REPO, "..", "..", "..")] : [REPO];
  for (const p of homes.map((home) => path.join(home, "analysis", "tracks.local.json"))) {
    try { if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, "utf-8").replace(/^\uFEFF/, "")); } catch { /* a broken config is no config */ }
  }
  return null;
}

/** Whether the work dir holds the track's cover. */
export function hasCover(slug: string): boolean {
  // (where the player keeps songs: rig/server/paths.ts)
  const dir = process.env.REFRACT_WORK_DIR || tracksConfig()?.work_dir || path.join(os.homedir(), "RefractSongs");
  return fs.existsSync(path.join(dir, slug, "cover.png"));
}
