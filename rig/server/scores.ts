// The night drive game's best runs (docs/DRIVE-GAME-PLAN.md, step 7: "in the player as a third choice beside Concert and
// Night drive, with best scores kept"), kept in `<library>/scores.json`: the best of each song on each level, by its
// points. They were each browser's own until then; a browser that still has some sends them up (src/drive/game-bests.ts).
import fs from "node:fs";
import path from "node:path";
import { isLevel, type Level } from "../src/drive/game-level.ts";
import { readJson, writeJson } from "./jsonfile.ts";

export interface Score {
  /** the points it is judged by */
  score: number;
  /** how close to the hits the lanes were left (0..1) */
  timing: number;
  crashes: number;
  /** the most cars in a row */
  longest: number;
  razor: number;
  close: number;
  clean: number;
  /** how hard the song was on that level then (1..10), and the show's seed, where known: another seed is other traffic */
  stars?: number;
  seed?: number;
  /** when it was driven, or first sent here (ISO) */
  at: string;
}
export type Run = Omit<Score, "at">;

/** A song's best on a level goes by this name. */
export const scoreKey = (slug: string, level: Level): string => `${slug}/${level}`;

interface ScoresFile { version: 1; scores: Record<string, Score> }

const COUNTS = ["score", "crashes", "longest", "razor", "close", "clean"] as const;

/** A run as this file keeps it: whole numbers from 0, a share; null for anything that is not one. */
export function runOf(body: Record<string, unknown>): Run | null {
  const num = (k: string): number | null => { const v = body[k]; return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null; };
  const timing = num("timing");
  if (timing === null || timing > 1) return null;
  const out: Record<string, number> = { timing };
  for (const k of COUNTS) { const v = num(k); if (v === null || v > 1e9) return null; out[k] = Math.round(v); }
  const stars = num("stars"), seed = num("seed");
  return { ...(out as unknown as Run), ...(stars !== null && stars <= 10 ? { stars } : {}), ...(seed !== null && Number.isSafeInteger(seed) ? { seed } : {}) };
}

export class Scores {
  private scores: Record<string, Score>;
  private readonly file: string;
  private readonly now: () => Date;

  constructor(libraryDir: string, now: () => Date = () => new Date()) {
    this.file = path.join(libraryDir, "scores.json");
    this.now = now;
    this.scores = {};
    // (the least of the player's files: one that cannot be read does not keep it from starting. It is put aside, and each
    // browser's own copies come up again as a game loads there)
    let kept: Record<string, Score> = {};
    try { kept = readJson<ScoresFile | null>(this.file, null)?.scores ?? {}; } catch (e) {
      console.error(`[player] ${(e as Error).message}: starting with no best runs`);
      try { fs.renameSync(this.file, `${this.file}.bad-${this.now().getTime()}`); } catch { /* left where it is */ }
    }
    // (an entry that is no run is left out rather than shown as one)
    for (const [k, v] of Object.entries(kept)) {
      const run = v && typeof v === "object" ? runOf(v as unknown as Record<string, unknown>) : null;
      if (run && isLevel(k.slice(k.lastIndexOf("/") + 1))) this.scores[k] = { ...run, at: typeof v.at === "string" ? v.at : "" };
    }
  }

  /** Every best run, by `scoreKey`. */
  all(): Record<string, Score> { return { ...this.scores }; }
  of(slug: string, level: Level): Score | undefined { return this.scores[scoreKey(slug, level)]; }

  /** Keep a run where it is the best yet of its song and level: whether it was. */
  keep(slug: string, level: Level, run: Run): boolean {
    const was = this.of(slug, level);
    if (was && was.score >= run.score) return false;
    const next = { ...this.scores, [scoreKey(slug, level)]: { ...run, at: this.now().toISOString() } };
    // (written first: one that could not be is not said to be kept)
    writeJson(this.file, { version: 1, scores: next } satisfies ScoresFile);
    this.scores = next;
    return true;
  }
}
