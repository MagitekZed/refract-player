// Where the player keeps things. The song library is the owner's music, so nothing of it lives in the repo: its maps,
// its list, the playlists and the import queue's state are under the analysis work dir (`<work_dir>/library/`, or
// REFRACT_LIBRARY_DIR), beside the cache entries the analysis already keeps there (the decoded mix, the stems, the
// stage records, the cover). The repo's own `maps/` stays the eval set: the tests run over every map in it.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJson } from "./jsonfile.ts";

const here = path.dirname(fileURLToPath(import.meta.url));

export interface TracksConfig { tracks: Record<string, { title: string; audio: string }>; work_dir: string; venv?: string; models_dir?: string }

export interface PlayerPaths {
  repo: string;
  /** analysis/: where `uv run refract ...` runs */
  analysisDir: string;
  /** the repo's maps/ (the eval set) */
  repoMaps: string;
  /** the analysis work dir: REFRACT_WORK_DIR, else the local configuration's, else `RefractSongs` in the user's own folder */
  workDir: string | null;
  /** what is wrong with the local configuration, where it is there and does not read (it is then as if it were not) */
  trouble?: string;
  /** the library's own folder, and its maps */
  libraryDir: string;
  libraryMaps: string;
  /** the eval tracks' titles and audio files (analysis/tracks.local.json) */
  evalTracks: Record<string, { title: string; audio: string }>;
  /** the folder of the analysis's Python environment, where the local configuration names one (`venv`: on the
   *  owner's machine the repo is on a pool of USB hard disks and the packages load from an SSD in a fraction of the
   *  time); null: uv's own, analysis/.venv */
  venv?: string | null;
}

/** Where songs are kept when nothing names a folder (analysis/refract_analysis/config.py and planner/src/library/cover.ts
 *  have the same). */
export const defaultWorkDir = (): string => path.join(os.homedir(), "RefractSongs");

/** The folders that may hold the local configuration: this checkout's, and for a git worktree of it (under
 *  .claude/worktrees) the main checkout's. */
export const configHomes = (repo: string): string[] => (/[\\/]\.claude[\\/]worktrees[\\/][^\\/]+$/.test(path.resolve(repo)) ? [repo, path.join(repo, "..", "..", "..")] : [repo]);

/** analysis/tracks.local.json in this checkout, else the main checkout's when this runs from a git worktree. */
/** The local configuration as every reader but the player takes it (the workshop pages' endpoints, the viewer): with the
 *  work dir filled in where it names none; null where there is a file and it does not read. */
export function tracksConfig(repo: string, env: NodeJS.ProcessEnv = process.env): TracksConfig | null {
  let bad = false;
  const cfg = readTracksConfig(repo, () => { bad = true; });
  return bad ? null : { ...cfg, tracks: cfg?.tracks ?? {}, work_dir: env.REFRACT_WORK_DIR || cfg?.work_dir || defaultWorkDir() };
}

export function readTracksConfig(repo: string, said: (trouble: string) => void = () => {}): TracksConfig | null {
  for (const d of ["analysis", "pilot"]) for (const p of configHomes(repo).map((home) => path.join(home, d, "tracks.local.json"))) {
    if (fs.existsSync(p)) { try { return readJson<TracksConfig | null>(p, null); } catch { said(`${p} does not read as JSON, and no song can be analysed till it does: write its folders with forward slashes (D:/Music), then start Refract again.`); return null; } }
  }
  return null;
}

export function resolvePaths(env: NodeJS.ProcessEnv = process.env, repo = path.resolve(here, "..", "..")): PlayerPaths {
  let trouble: string | undefined;
  const cfg = readTracksConfig(repo, (t) => { trouble = t; });
  const workDir = env.REFRACT_WORK_DIR || cfg?.work_dir || defaultWorkDir();
  const libraryDir = env.REFRACT_LIBRARY_DIR || path.join(workDir, "library");
  return {
    repo, analysisDir: path.join(repo, "analysis"), repoMaps: path.join(repo, "maps"), workDir, libraryDir,
    libraryMaps: path.join(libraryDir, "maps"), evalTracks: cfg?.tracks ?? {}, venv: cfg?.venv || null, ...(trouble ? { trouble } : {}),
  };
}
