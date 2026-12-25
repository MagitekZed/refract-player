// Notes while watching (the owner, 2026-12-04: "Start with notes"; of the plan, 2026-11-28: "screenshot every time,
// discarded if i cancel the feedback"). A note is a moment of a show with a verdict, a line and a screenshot, kept in
// `<library>/notes.json`, its picture in `<library>/notes/<id>.jpg`. It says where to find the moment again (the track,
// the time, the bar and beat, the seed, the planner's switches, the shot on screen and the planner that wrote it), so
// a tuning session opens each one where it was seen, and the player can play it again.
import fs from "node:fs";
import path from "node:path";
import { readJson, writeJson } from "./jsonfile.ts";
import { isLevel, type Level } from "../src/drive/game-level.ts";

export type Verdict = "up" | "down";

export interface NoteShot {
  /** the camera preset on screen (the show's own cut, or one held) */
  preset: string | null;
  /** the planner's word for the shot, where the show's camera cue has one ("the verse's voice, close on the singer") */
  note: string | null;
  /** held by hand rather than the show's own */
  held: boolean;
}

export interface Note {
  id: string;
  /** when it was written (ISO) */
  at: string;
  /** the library's track, and its slug and title as they were */
  track: string;
  slug: string;
  title: string;
  /** the moment: seconds on the track's clock, and the bar (the sheet's, from 0) and beat there */
  t: number;
  bar: number | null;
  beat: number | null;
  /** the show as it was written: its seed, the planner's switches that were off, the planner's name and version */
  seed: number | null;
  switches: string[];
  planner: string | null;
  shot: NoteShot | null;
  /** what the song was shown as, where it was not the concert (src/player/views.ts) */
  view?: "drive" | "game";
  /** the game's level: another is other traffic */
  level?: Level;
  verdict: Verdict | null;
  text: string;
  /** a screenshot is kept (`imageOf`) */
  image: boolean;
  /** looked at and dealt with */
  done?: boolean;
}

/** What a page asks to keep: the note less what this file gives it (its id, its time, the picture's place). */
export type NoteInput = Omit<Note, "id" | "at" | "image" | "done">;

interface NotesFile { version: 1; notes: Note[] }

/** The most a screenshot may weigh (a JPEG at a few hundred pixels is a few dozen KB). */
export const NOTE_IMAGE_MAX = 2 * 1024 * 1024;

export class Notes {
  private notes: Note[];
  private readonly file: string;
  private readonly dir: string;
  private readonly now: () => Date;

  constructor(libraryDir: string, now: () => Date = () => new Date()) {
    this.file = path.join(libraryDir, "notes.json");
    this.dir = path.join(libraryDir, "notes");
    this.now = now;
    this.notes = readJson<NotesFile>(this.file, { version: 1, notes: [] }).notes ?? [];
  }

  /** The notes, the newest first. */
  list(): Note[] { return [...this.notes].sort((a, b) => b.at.localeCompare(a.at)); }
  get(id: string): Note | undefined { return this.notes.find((n) => n.id === id); }

  /** Keep a note, with its screenshot where there is one. */
  add(input: NoteInput, jpeg?: Buffer | null): Note {
    const at = this.now().toISOString();
    let id = `n-${Date.parse(at).toString(36)}`;
    for (let k = 2; this.notes.some((n) => n.id === id); k++) id = `n-${Date.parse(at).toString(36)}-${k}`;
    const image = !!jpeg?.length;
    if (image) {
      fs.mkdirSync(this.dir, { recursive: true });
      fs.writeFileSync(this.imagePath(id), jpeg!);
    }
    const note: Note = { ...input, id, at, image };
    this.notes.push(note);
    this.save();
    return note;
  }

  /** Mark a note dealt with, or not. */
  setDone(id: string, done: boolean): Note | undefined {
    const n = this.get(id);
    if (!n) return undefined;
    if (done) n.done = true; else delete n.done;
    this.save();
    return n;
  }

  /** Throw a note away, and its screenshot. */
  remove(id: string): boolean {
    const i = this.notes.findIndex((n) => n.id === id);
    if (i < 0) return false;
    const [n] = this.notes.splice(i, 1);
    if (n.image) fs.rmSync(this.imagePath(id), { force: true });
    this.save();
    return true;
  }

  /** A note's screenshot on disk, or null. */
  imageOf(id: string): string | null {
    const n = this.get(id);
    if (!n?.image || !/^[a-z0-9-]+$/.test(id)) return null;
    const p = this.imagePath(id);
    return fs.existsSync(p) ? p : null;
  }

  private imagePath(id: string): string { return path.join(this.dir, `${id}.jpg`); }
  private save(): void { writeJson(this.file, { version: 1, notes: this.notes } satisfies NotesFile); }
}

const str = (v: unknown, max = 2000): string => (typeof v === "string" ? v.slice(0, max) : "");
const numOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** A page's note as this file keeps it: every field checked, the switches only the words `known` lists. */
export function noteInput(body: Record<string, unknown>, track: { id: string; slug: string; title: string }, known: readonly string[]): NoteInput {
  const shot = body.shot && typeof body.shot === "object" ? (body.shot as Record<string, unknown>) : null;
  const verdict = body.verdict === "up" || body.verdict === "down" ? body.verdict : null;
  const switches = Array.isArray(body.switches) ? [...new Set(body.switches.filter((w): w is string => typeof w === "string" && known.includes(w)))] : [];
  return {
    track: track.id, slug: track.slug, title: track.title,
    t: Math.max(0, numOrNull(body.t) ?? 0),
    bar: numOrNull(body.bar), beat: numOrNull(body.beat),
    seed: numOrNull(body.seed), switches,
    planner: str(body.planner, 120) || null,
    shot: shot ? { preset: str(shot.preset, 60) || null, note: str(shot.note, 300) || null, held: shot.held === true } : null,
    ...(body.view === "drive" || body.view === "game" ? { view: body.view } : {}),
    ...(body.view === "game" && isLevel(body.level) ? { level: body.level } : {}),
    verdict,
    text: str(body.text, 2000).trim(),
  };
}

/** A screenshot sent as a data URL (`data:image/jpeg;base64,...`): its bytes, or null where there is none or it is not
 *  a JPEG within NOTE_IMAGE_MAX. */
export function jpegOf(dataUrl: unknown): Buffer | null {
  if (typeof dataUrl !== "string") return null;
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return null;
  const b = Buffer.from(m[1], "base64");
  return b.length && b.length <= NOTE_IMAGE_MAX && b[0] === 0xff && b[1] === 0xd8 ? b : null;
}
