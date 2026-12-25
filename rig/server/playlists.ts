// Playlists: named, ordered lists of the library's tracks, kept in `<library>/playlists.json`. A track may be on a
// list more than once (it is a list, not a set); a track taken out of the library leaves every list.
import path from "node:path";
import { readJson, writeJson } from "./jsonfile.ts";

export interface Playlist { id: string; name: string; tracks: string[]; createdAt: string; updatedAt: string }
interface PlaylistFile { version: 1; playlists: Playlist[] }

export class Playlists {
  private lists: Playlist[];
  private readonly file: string;
  private readonly now: () => Date;

  constructor(dir: string, now: () => Date = () => new Date()) {
    this.file = path.join(dir, "playlists.json");
    this.now = now;
    this.lists = readJson<PlaylistFile>(this.file, { version: 1, playlists: [] }).playlists ?? [];
  }

  list(): Playlist[] { return this.lists; }
  get(id: string): Playlist | undefined { return this.lists.find((p) => p.id === id); }

  /** A new list; a name already taken gets a number after it. */
  create(name: string, tracks: string[] = []): Playlist {
    const base = name.trim() || "New playlist";
    let n = base;
    for (let k = 2; this.lists.some((p) => p.name.toLowerCase() === n.toLowerCase()); k++) n = `${base} ${k}`;
    const at = this.now().toISOString();
    let id = `pl-${Date.parse(at).toString(36)}`;
    for (let k = 2; this.lists.some((p) => p.id === id); k++) id = `pl-${Date.parse(at).toString(36)}-${k}`;
    const p: Playlist = { id, name: n, tracks: [...tracks], createdAt: at, updatedAt: at };
    this.lists.push(p);
    this.save();
    return p;
  }

  rename(id: string, name: string): Playlist | undefined {
    const p = this.get(id), n = name.trim();
    if (!p || !n) return p;
    p.name = n;
    return this.touch(p);
  }

  remove(id: string): boolean {
    const i = this.lists.findIndex((p) => p.id === id);
    if (i < 0) return false;
    this.lists.splice(i, 1);
    this.save();
    return true;
  }

  /** Add tracks at a place (the end by default). */
  add(id: string, tracks: string[], at?: number): Playlist | undefined {
    const p = this.get(id);
    if (!p) return undefined;
    const i = at === undefined ? p.tracks.length : Math.max(0, Math.min(p.tracks.length, at));
    p.tracks.splice(i, 0, ...tracks);
    return this.touch(p);
  }

  /** Take the entry at a place off the list. */
  removeAt(id: string, index: number): Playlist | undefined {
    const p = this.get(id);
    if (!p || index < 0 || index >= p.tracks.length) return p;
    p.tracks.splice(index, 1);
    return this.touch(p);
  }

  /** Move the entry at `from` to `to`. */
  move(id: string, from: number, to: number): Playlist | undefined {
    const p = this.get(id);
    if (!p || from < 0 || from >= p.tracks.length) return p;
    const [x] = p.tracks.splice(from, 1);
    p.tracks.splice(Math.max(0, Math.min(p.tracks.length, to)), 0, x);
    return this.touch(p);
  }

  /** A track left the library: it leaves every list. */
  dropTrack(trackId: string): void {
    let any = false;
    for (const p of this.lists) { const n = p.tracks.length; p.tracks = p.tracks.filter((t) => t !== trackId); if (p.tracks.length !== n) { p.updatedAt = this.now().toISOString(); any = true; } }
    if (any) this.save();
  }

  private touch(p: Playlist): Playlist { p.updatedAt = this.now().toISOString(); this.save(); return p; }
  private save(): void { writeJson(this.file, { version: 1, playlists: this.lists } satisfies PlaylistFile); }
}
