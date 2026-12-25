// A link to the exact show (the owner's list, 2026-12-03: "a link to the exact show: song, seed, switches, camera and
// time in one address"; built with the notes, 2026-12-04). The player opened at `/?show=<slug>&seed=<n>&t=<s>`, with
// the planner's switches that were off (`&held=0`, as the rig page takes them) and a camera held by hand (`&cam=`),
// loads that track at that time, its show written with that seed and those switches.

import { isView, type View } from "./views.ts";
import { isLevel, type Level } from "../drive/game-level.ts";

export interface ShowLink {
  slug: string;
  /** the seed the show was written with ("" for the track's own) */
  seed: string;
  /** seconds on the track's clock */
  t: number;
  /** the planner's switches that were off */
  switches: string[];
  /** a camera held by hand, or null for the show's own */
  cam: string | null;
  /** what it was shown as (views.ts) */
  view: View;
  /** the game's level (another is other traffic) */
  level?: Level;
}

/** The planner's switches in an ask (`&held=0&drums=0`), the words `known` lists. */
export function switchesOf(ask: string, known: readonly string[]): string[] {
  const q = new URLSearchParams(ask.replace(/^[?&]+/, ""));
  return known.filter((w) => q.get(w) === "0");
}

/** The ask for a show written with these switches off. */
export const askOf = (switches: readonly string[]): string => switches.map((w) => `&${w}=0`).join("");

/** The link's address on this origin. */
export function linkOf(origin: string, l: ShowLink): string {
  const q = new URLSearchParams({ show: l.slug });
  if (/^\d+$/.test(l.seed)) q.set("seed", l.seed);
  q.set("t", (Math.max(0, l.t)).toFixed(1));
  for (const w of l.switches) q.set(w, "0");
  if (l.cam) q.set("cam", l.cam);
  if (l.view !== "concert") q.set("view", l.view);
  if (l.view === "game" && l.level) q.set("level", l.level);
  return `${origin.replace(/\/+$/, "")}/?${q.toString()}`;
}

/** The link in a page's address (`location.search`), or null where it holds none. */
export function readLink(search: string, known: readonly string[]): ShowLink | null {
  const q = new URLSearchParams(search.replace(/^\?/, ""));
  const slug = q.get("show");
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) return null;
  const seed = q.get("seed") ?? "";
  const t = Number(q.get("t"));
  const cam = q.get("cam"), view = q.get("view"), level = q.get("level");
  return { slug, seed: /^\d+$/.test(seed) ? seed : "", t: Number.isFinite(t) && t > 0 ? t : 0, switches: switchesOf(search, known), cam: cam && /^[a-z0-9@-]+$/i.test(cam) ? cam : null, view: isView(view) ? view : "concert", ...(view === "game" && isLevel(level) ? { level } : {}) };
}

/** A time as the player's list shows it (m:ss). */
export const mmss = (t: number): string => `${Math.floor(Math.max(0, t) / 60)}:${String(Math.floor(Math.max(0, t) % 60)).padStart(2, "0")}`;
