// Loading the answer keys and the maps they score (Node only; the reading itself never touches the file system).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ReadableMap } from "./types.ts";
import { sheetClock, type AnswerKey, type Clock, type OwnerNote, type SheetGridSpec } from "./score.ts";

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
export const KEY_DIR = path.join(REPO, "planner", "answer-keys");
/** The six target shows, one per class plus Sk8er Boi and Sandstorm (fast). */
export const KEYED = ["someone-like-you", "losing-my-religion", "children", "sk8er-boi", "sandstorm", "becoming-insane"];
/** Analysed tracks no key was written for: the reading is checked on them by eye. */
export const UNSEEN = ["one", "amaranth", "get-lucky", "in-da-club", "once-upon-a-time", "vagrant-story-opening"];

export function loadMap(slug: string): ReadableMap | null {
  const p = path.join(REPO, "maps", `${slug}.json`);
  return fs.existsSync(p) ? (JSON.parse(fs.readFileSync(p, "utf-8")) as ReadableMap) : null;
}

export function loadKey(slug: string): { key: AnswerKey; clock: (map: ReadableMap) => Clock } {
  const key = JSON.parse(fs.readFileSync(path.join(KEY_DIR, `${slug}.json`), "utf-8")) as AnswerKey;
  const sheet = JSON.parse(fs.readFileSync(path.join(REPO, key.sheet), "utf-8")) as { grid?: SheetGridSpec };
  return { key, clock: (map) => sheetClock(map, sheet.grid ?? null) };
}

export function loadNotes(): OwnerNote[] {
  return (JSON.parse(fs.readFileSync(path.join(KEY_DIR, "owner-notes.json"), "utf-8")) as { notes: OwnerNote[] }).notes;
}
