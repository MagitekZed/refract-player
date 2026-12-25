// The best run of a song on each level, as the game shows them (game-page.ts): the library's (server/scores.ts), so they
// are the same in every browser, with a copy in this one for when the server is not to be had. What this browser has that
// the library has not, or has better, goes up when a game loads: the runs from before the library kept them, and any
// driven while it was away.
import { LEVELS, isLevel, type Level } from "./game-level.ts";
import type { Run } from "../../server/scores.ts";

/** Where this browser's copy is. */
export const BESTS_STORE = "refract.drive.best";
const nameOf = (slug: string, level: Level): string => `${slug}/${level}`;
const isRun = (x: unknown): x is Run => { const r = x as Run | null; return !!r && typeof r === "object" && Number.isFinite(r.score) && Number.isFinite(r.timing); };

export class Bests {
  private readonly here: Record<string, Run>;
  constructor(private readonly slug: string, private readonly store: Pick<Storage, "getItem" | "setItem"> = localStorage, private readonly ask: typeof fetch = (...a) => fetch(...a)) {
    this.here = this.copy();
  }

  private copy(): Record<string, Run> {
    try { return Object.fromEntries(Object.entries((JSON.parse(this.store.getItem(BESTS_STORE) ?? "{}") ?? {}) as Record<string, unknown>).filter(([, v]) => isRun(v))) as Record<string, Run>; } catch { return {}; }
  }
  /** Written over what is there now, and not over what was when this page loaded: another page may have added to it, and
   *  what is as good there stays. */
  private write(name: string, run: Run): boolean {
    const now = this.copy();
    if (now[name] && now[name].score >= run.score) return true;
    try { this.store.setItem(BESTS_STORE, JSON.stringify({ ...now, [name]: run })); return true; } catch { return false; }
  }
  /** Sent up: the library's best then, null where it could not be. */
  private async send(name: string, run: Run): Promise<Run | null> {
    const at = name.lastIndexOf("/");
    try {
      const r = await this.ask("/api/player/score", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...run, track: name.slice(0, at), level: name.slice(at + 1) }) });
      if (!r.ok) return null;
      const { best } = (await r.json()) as { best?: unknown };
      return isRun(best) ? best : run;
    } catch { return null; }
  }

  /** The best run of this song on a level. */
  of(level: Level): Run | null { return this.here[nameOf(this.slug, level)] ?? null; }

  /** A run that is over: whether it is the best yet as far as is known here; and then `kept`, or `beaten` by one the library
   *  has had since from elsewhere, or `lost` where neither it nor the browser would store it. */
  keep(level: Level, run: Run): { best: boolean; saved: Promise<"kept" | "beaten" | "lost"> } {
    const name = nameOf(this.slug, level), there = this.copy()[name];
    // (another page of this browser may have a better one by now)
    if (there && !(this.here[name]?.score >= there.score)) this.here[name] = there;
    const was = this.of(level);
    if (was && run.score <= was.score) return { best: false, saved: Promise.resolve("kept") };
    this.here[name] = run;
    const local = this.write(name, run);
    return { best: true, saved: this.send(name, run).then((theirs) => {
      if (!theirs) return local ? "kept" : "lost";
      if (theirs.score <= run.score) return "kept";
      this.here[name] = theirs; this.write(name, theirs);
      return "beaten";
    }) };
  }

  /** The library's brought in, and what is better here sent up to it. True where this song's have changed. */
  async load(): Promise<boolean> {
    let theirs: Record<string, unknown>;
    try {
      const r = await this.ask("/api/player/scores");
      if (!r.ok) return false;
      theirs = ((await r.json()) as { scores?: Record<string, unknown> }).scores ?? {};
    } catch { return false; }
    let changed = false;
    for (const level of LEVELS) {
      const name = nameOf(this.slug, level), run = theirs[name], mine = this.here[name];
      if (!isRun(run) || (mine && mine.score >= run.score)) continue;
      this.here[name] = run; this.write(name, run);
      changed = true;
    }
    for (const [name, run] of Object.entries(this.here)) {
      const its = theirs[name];
      if (isLevel(name.slice(name.lastIndexOf("/") + 1)) && !(isRun(its) && its.score >= run.score)) await this.send(name, run);
    }
    return changed;
  }
}
