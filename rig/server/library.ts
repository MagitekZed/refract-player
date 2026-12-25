// The song library: every track the player knows, each with where its audio is, whether its song map exists yet
// and where the analysis keeps its cache entry. Two kinds: the repo's eval tracks (a map in `maps/`, listed as they
// are and never written here) and the owner's own, added through the player and kept in `<library>/library.json`.
// A track's id is its slug, unique in the library; the same file added twice is the same track.
import fs from "node:fs";
import path from "node:path";
import { readJson, writeJson } from "./jsonfile.ts";
import { slugify, type Meta } from "./probe.ts";
import type { PlayerPaths } from "./paths.ts";

/** `ready`: its map exists and it plays as a show. `queued`, `analysing`, `paused`: on the import queue (it plays as
 *  plain audio meanwhile). `failed`: the analysis did not finish; the queue keeps why. `idle`: in the library, not
 *  analysed and not on the queue (taken off it by the owner). */
export type TrackStatus = "ready" | "queued" | "analysing" | "paused" | "failed" | "idle";

export interface Track {
  id: string;
  slug: string;
  title: string;
  artist: string;
  album: string;
  durationS: number;
  /** the audio file ("" where an eval track's file is not known on this machine) */
  source: string;
  addedAt: string;
  status: TrackStatus;
  /** an eval track of the repo (its map is in the repo's maps/) */
  builtin?: boolean;
  /** its song map, once analysed */
  map?: string;
  /** the analysis's cache entry for it (the decoded mix, the cover) */
  entryDir?: string;
  error?: string;
}

interface LibraryFile { version: 1; tracks: Track[] }

/** "Artist - Title" as the eval tracks are titled. */
export function splitTitle(full: string): { artist: string; title: string } {
  const m = /^(.+?)\s+-\s+(.+)$/.exec(full);
  return m ? { artist: m[1].trim(), title: m[2].trim() } : { artist: "", title: full };
}

/** A map's length in seconds from the head of its file (the track block comes first; the whole map is megabytes). */
export function mapDuration(file: string): number {
  try {
    const fd = fs.openSync(file, "r");
    try {
      const buf = Buffer.alloc(4096);
      const n = fs.readSync(fd, buf, 0, buf.length, 0);
      const m = /"duration_s":\s*([0-9.]+)/.exec(buf.toString("utf-8", 0, n));
      return m ? Number(m[1]) : 0;
    } finally { fs.closeSync(fd); }
  } catch { return 0; }
}

const samePath = (a: string, b: string) => !!a && !!b && path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

export class Library {
  private own: Track[] = [];
  private builtins: Track[] = [];
  private readonly file: string;
  readonly paths: PlayerPaths;

  constructor(paths: PlayerPaths) {
    this.paths = paths;
    this.file = path.join(paths.libraryDir, "library.json");
    this.own = readJson<LibraryFile>(this.file, { version: 1, tracks: [] }).tracks ?? [];
    this.refreshBuiltins();
  }

  /** The repo's eval tracks as they are on disk now: one for every map in maps/. */
  refreshBuiltins(): void {
    const p = this.paths;
    let slugs: string[] = [];
    try { slugs = fs.readdirSync(p.repoMaps).filter((f) => /^[a-z0-9-]+\.json$/.test(f)).map((f) => f.slice(0, -5)).sort(); } catch { /* no maps/ */ }
    this.builtins = slugs.map((slug): Track => {
      const cfg = p.evalTracks[slug];
      const map = path.join(p.repoMaps, `${slug}.json`);
      const { artist, title } = splitTitle(cfg?.title ?? slug);
      const entryDir = p.workDir ? path.join(p.workDir, slug) : undefined;
      return { id: slug, slug, title, artist, album: "", durationS: mapDuration(map), source: cfg?.audio ?? "", addedAt: "", status: "ready", builtin: true, map, ...(entryDir ? { entryDir } : {}) };
    });
  }

  /** Every track: the owner's own first as added, then the eval set. */
  list(): Track[] { return [...this.own, ...this.builtins]; }
  get(id: string): Track | undefined { return this.own.find((t) => t.id === id) ?? this.builtins.find((t) => t.id === id); }
  bySource(file: string): Track | undefined { return this.list().find((t) => samePath(t.source, file)); }

  /** A slug no track has yet, from a name. */
  freeSlug(name: string): string {
    const base = slugify(name);
    const taken = new Set(this.list().map((t) => t.slug));
    if (!taken.has(base)) return base;
    for (let k = 2; ; k++) if (!taken.has(`${base}-${k}`)) return `${base}-${k}`;
  }

  /** Add a file to the library as `queued` (or return the track it already is). */
  add(file: string, meta: Meta, now = new Date()): { track: Track; added: boolean } {
    const had = this.bySource(file);
    if (had) return { track: had, added: false };
    const slug = this.freeSlug(meta.artist ? `${meta.artist} ${meta.title}` : meta.title);
    const track: Track = { id: slug, slug, title: meta.title, artist: meta.artist, album: meta.album, durationS: meta.durationS, source: path.resolve(file), addedAt: now.toISOString(), status: "queued" };
    this.own.push(track);
    this.save();
    return { track, added: true };
  }

  /** Change one of the owner's tracks (an eval track is as the repo has it). */
  update(id: string, patch: Partial<Omit<Track, "id" | "slug" | "builtin">>): Track | undefined {
    const t = this.own.find((x) => x.id === id);
    if (!t) return undefined;
    Object.assign(t, patch);
    for (const k of Object.keys(t) as (keyof Track)[]) if (t[k] === undefined) delete t[k];
    this.save();
    return t;
  }

  /** Take a track out of the library. Its file, its map and its cache entry stay where they are. */
  remove(id: string): boolean {
    const i = this.own.findIndex((t) => t.id === id);
    if (i < 0) return false;
    this.own.splice(i, 1);
    this.save();
    return true;
  }

  private save(): void { writeJson(this.file, { version: 1, tracks: this.own } satisfies LibraryFile); }

  /** Where a track's map goes when the analysis writes it. */
  mapPathFor(slug: string): string { return path.join(this.paths.libraryMaps, `${slug}.json`); }
  /** The decoded mix of a track, where its cache entry has one. */
  mixOf(t: Track): string | null { const p = t.entryDir ? path.join(t.entryDir, "mix.wav") : ""; return p && fs.existsSync(p) ? p : null; }
  coverOf(t: Track): string | null { const p = t.entryDir ? path.join(t.entryDir, "cover.png") : ""; return p && fs.existsSync(p) ? p : null; }
}
