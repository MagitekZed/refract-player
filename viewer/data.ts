// What the viewer's dev server reads from disk: the repo's eval set (maps/) and the player's library, the owner's own
// songs (the owner, 2026-11-14, on the viewer listing the thirteen eval tracks alone: "Yes, add them"). A library
// track's map and its sidecars live under <work_dir>/library/maps, never in the repo (rig/server/paths.ts: the repo's
// maps/ stays the eval set, and the rig's tests run over every map in it), and its decoded mix in the analysis's cache
// entry, as an eval track's does. Plain Node, no Vite in it, so it is tested as it is (data.test.ts).
import fs from "node:fs";
import path from "node:path";
import { readJson } from "../rig/server/jsonfile.ts";
import { tracksConfig, type TracksConfig } from "../rig/server/paths.ts";

export type { TracksConfig };

/** analysis/tracks.local.json (pilot/ before Phase 1): the eval tracks' titles and the analysis work dir. */
export const readTracks = (repo: string): TracksConfig | null => tracksConfig(repo);

/** The decoded mix for a slug: <work_dir>/<slug>/mix.wav, else the entry whose track.json carries the hash. */
export function mixPath(cfg: TracksConfig | null, slug: string, sha: string | null): string | null {
  if (!cfg) return null;
  const direct = path.join(cfg.work_dir, slug, "mix.wav");
  if (fs.existsSync(direct)) return direct;
  if (!sha || !fs.existsSync(cfg.work_dir)) return null;
  for (const d of fs.readdirSync(cfg.work_dir)) {
    const marker = path.join(cfg.work_dir, d, "track.json");
    try {
      const m = JSON.parse(fs.readFileSync(marker, "utf-8"));
      if (m.source_sha256 === sha) {
        const p = path.join(cfg.work_dir, d, "mix.wav");
        if (fs.existsSync(p)) return p;
      }
    } catch { /* not an entry */ }
  }
  return null;
}

/** The first few KB of a map hold its header: title and profile without parsing a megabyte. */
export function mapHeader(p: string): { title?: string; profile?: string; schema?: string } {
  const fd = fs.openSync(p, "r");
  try {
    const buf = Buffer.alloc(4096);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    const head = buf.toString("utf-8", 0, n);
    const g = (re: RegExp) => { const m = head.match(re); return m ? m[1] : undefined; };
    return { title: g(/"title":"((?:[^"\\]|\\.)*)"/), profile: g(/"analysis_profile":"([^"]*)"/), schema: g(/"schema_version":\s*"([^"]*)"/) };
  } finally { fs.closeSync(fd); }
}

/** The endings of a map's sidecars in a maps folder: everything else ending in .json there is a map. */
export const SIDECARS = [".eval.json", ".verdicts.json", ".cues.json", ".ref-lights.json"];

/** One of the owner's own tracks as the player's library file has it (rig/server/library.ts). */
export type LibTrack = { slug: string; title?: string; artist?: string; status?: string; map?: string; entryDir?: string };

/** The player's library: its maps folder and its tracks. `REFRACT_LIBRARY_DIR` names the folder, as for the player;
 *  otherwise it is <work_dir>/library. Empty where there is none yet, or its file will not read (the eval set alone is
 *  then listed). A slug is letters, digits and dashes, as the player makes them: nothing else is taken for one. */
export function library(cfg: TracksConfig | null, env: NodeJS.ProcessEnv = process.env): { maps: string; tracks: LibTrack[] } {
  const dir = env.REFRACT_LIBRARY_DIR || (cfg?.work_dir ? path.join(cfg.work_dir, "library") : "");
  if (!dir) return { maps: "", tracks: [] };
  let tracks: LibTrack[] = [];
  try { tracks = readJson<{ tracks?: LibTrack[] }>(path.join(dir, "library.json"), {}).tracks ?? []; } catch { /* a file that will not read */ }
  return { maps: path.join(dir, "maps"), tracks: tracks.filter((t) => !!t && typeof t.slug === "string" && /^[a-z0-9-]+$/.test(t.slug)) };
}

/** The folder a track's map and sidecars are in: the repo's maps/ for an eval track, the library's for one of the
 *  owner's (`own`). A slug in both is the repo's; one in neither is looked for in the repo, as before. */
export function folderOf(repoMaps: string, cfg: TracksConfig | null, slug: string, env: NodeJS.ProcessEnv = process.env): { dir: string; own: boolean } {
  if (fs.existsSync(path.join(repoMaps, `${slug}.json`))) return { dir: repoMaps, own: false };
  const lib = library(cfg, env);
  if (lib.maps && lib.tracks.some((t) => t.slug === slug) && fs.existsSync(path.join(lib.maps, `${slug}.json`))) return { dir: lib.maps, own: true };
  return { dir: repoMaps, own: false };
}

/** A library track's decoded mix: in the cache entry the library names for it, else where an eval track's would be. */
export function ownMix(cfg: TracksConfig | null, t: LibTrack, sha: string | null = null): string | null {
  if (t.entryDir) { const p = path.join(t.entryDir, "mix.wav"); if (fs.existsSync(p)) return p; }
  return mixPath(cfg, t.slug, sha);
}

export interface TrackEntry { slug: string; title: string; profile: string; schema: string; hasAudio: boolean; hasEval: boolean; hasVerdicts: boolean; hasCues: boolean; hasRef: boolean; /** one of the owner's own songs, from the player's library */ library?: true }

/** The track picker's list: the eval set by title, then the owner's own songs that have a map, by title, under the
 *  names the library gives them ("Artist - Title"; a map's own title is the file's name). */
export function listTracks(repoMaps: string, cfg: TracksConfig | null, env: NodeJS.ProcessEnv = process.env): TrackEntry[] {
  const row = (dir: string, slug: string, title: string | undefined, hasAudio: boolean): TrackEntry => {
    const h = mapHeader(path.join(dir, `${slug}.json`));
    const has = (ending: string) => fs.existsSync(path.join(dir, `${slug}${ending}`));
    return { slug, title: title ?? h.title ?? cfg?.tracks[slug]?.title ?? slug, profile: h.profile ?? "?", schema: h.schema ?? "?", hasAudio, hasEval: has(".eval.json"), hasVerdicts: has(".verdicts.json"), hasCues: has(".cues.json"), hasRef: has(".ref-lights.json") };
  };
  const byTitle = (a: TrackEntry, b: TrackEntry) => a.title.localeCompare(b.title);
  const files = fs.existsSync(repoMaps) ? fs.readdirSync(repoMaps).filter((f) => f.endsWith(".json") && !SIDECARS.some((s) => f.endsWith(s))) : [];
  const evalSet = files.map((f) => { const slug = f.replace(/\.json$/, ""); return row(repoMaps, slug, undefined, !!mixPath(cfg, slug, null)); }).sort(byTitle);
  const taken = new Set(evalSet.map((t) => t.slug));
  const lib = library(cfg, env);
  const own = lib.tracks.filter((t) => !taken.has(t.slug) && fs.existsSync(path.join(lib.maps, `${t.slug}.json`)))
    .map((t): TrackEntry => ({ ...row(lib.maps, t.slug, t.title ? (t.artist ? `${t.artist} - ${t.title}` : t.title) : undefined, !!ownMix(cfg, t)), library: true })).sort(byTitle);
  return [...evalSet, ...own];
}
