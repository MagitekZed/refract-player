// The dev server's pages. The player is the base URL (index.html; the owner, 2026-11-18: "the base url is the main
// player and then there's a menu to switch to all of our spikes and tools"), and every other page is a tool or a spike
// the menu switches to: the player's top bar has it (player/main.ts), and each tool's own page has it where it keeps
// an element with the id `pages` (page-menu.ts). A page that shows one song opens on the song the page left has in
// hand, a show of it on that show's seed.
//
// A new page: its HTML file in rig/, a line here, and in the file an element with the id `pages` and
// `<script type="module" src="/src/page-menu.ts"></script>` (pages.test.ts holds each to it).

export interface Page {
  id: string;
  /** its path on the dev server (the HTML file in rig/; `/` is index.html) */
  path: string;
  name: string;
  /** what it is for, a line under its name in the menu */
  what: string;
  group: "player" | "tools" | "spikes";
  /** it shows one song: `?track=<slug>` */
  track?: boolean;
  /** and one generated show of it: `&seed=<n>` */
  seed?: boolean;
}

export const PAGES: Page[] = [
  { id: "player", path: "/", name: "Player", what: "The library, the import queue and the show", group: "player" },
  { id: "rig", path: "/rig.html", name: "Rig page", what: "One show with its loop, its seek and every dial", group: "tools", track: true, seed: true },
  { id: "wall", path: "/wall.html", name: "Wall preview", what: "The LED wall's picture on its own", group: "tools", track: true, seed: true },
  { id: "palettes", path: "/palettes.html", name: "Palettes", what: "The colours a song's seeds draw", group: "tools", track: true },
  { id: "band", path: "/band.html", name: "Band", what: "The players and their gear up close", group: "spikes", track: true },
  { id: "drummer", path: "/drummer.html", name: "Drummer", what: "The drummer's body on the kit's hits", group: "spikes", track: true },
  { id: "props", path: "/props.html", name: "Props", what: "The stage's objects, as they are against rebuilt", group: "spikes" },
  { id: "drive", path: "/drive.html", name: "Night drive", what: "The song as a drive through a neon city", group: "spikes", track: true, seed: true },
  { id: "kit", path: "/drive-kit.html", name: "Building kit", what: "The night drive's buildings, built from pieces", group: "spikes" },
  { id: "cars", path: "/drive-cars.html", name: "Traffic", what: "The night drive's other cars and their mixes", group: "spikes" },
  { id: "map", path: "/drive-map.html", name: "City map", what: "The night drive's city grid from above", group: "spikes", track: true, seed: true },
];

/** The menu's headings, in its order (the player has none: it is the first line). */
export const GROUPS: { group: Page["group"]; heading: string }[] = [
  { group: "player", heading: "" },
  { group: "tools", heading: "Tools" },
  { group: "spikes", heading: "Spikes" },
];

/** The song map viewer: a dev server of its own (viewer/, `npm run dev` there, port 5190), so the menu's last line
 *  and a new tab; `reach` says whether it is up. */
export const VIEWER = { name: "Song map viewer", url: "http://localhost:5190/", what: "A song's analysis as lanes", down: "Not running: npm ci, then npm run dev, in viewer/" };

/** The song a page has in hand, and the seed of its show. */
export interface Here { track?: string | null; seed?: string | number | null }

/** A page's address for the song in hand: the track where the page shows one, the seed where it shows a generated
 *  show, and for the rig page the house, the generated show and the audio (the address the player's "rig page" link
 *  always had); the page alone where there is no song, and the player always (it keeps its own place). */
export function hrefOf(page: Page, here: Here = {}): string {
  const track = page.track && here.track && /^[a-z0-9-]+$/.test(here.track) ? here.track : null;
  if (!track) return page.path;
  const seed = page.seed && here.seed != null && /^\d+$/.test(String(here.seed)) ? `&seed=${here.seed}` : "";
  return page.id === "rig" ? `${page.path}?scene=house&track=${track}${seed}&gen=1&audio=1` : `${page.path}?track=${track}${seed}`;
}

/** The page at a path (`/index.html` is the player's), or null. */
export function pageOf(pathname: string): Page | null {
  const p = pathname === "/index.html" ? "/" : pathname;
  return PAGES.find((x) => x.path === p) ?? null;
}

/** The song in hand as a page's own address says it (`?track=`, `&seed=`). */
export function hereOf(search: string): Here {
  const q = new URLSearchParams(search);
  return { track: q.get("track"), seed: q.get("seed") };
}

// what the rig page's address may carry: the base URL with any of these was the rig page's until 2026-11-18
const RIG_ASKS = ["track", "scene", "sheet", "gen", "seed", "res", "audio", "embed", "export"];

/** Where an address from before the player took the base URL goes now, or null: `/player.html` is `/` (its query
 *  kept: `?debug=1`), and the base URL asked as the rig page was (`/?scene=house&track=...`) is `/rig.html` with the
 *  same query. The dev server answers these with a redirect (vite.config.ts), so a bookmark, a note or an older
 *  script still lands. */
export function redirectOf(url: string): string | null {
  const at = url.indexOf("?"), path = at < 0 ? url : url.slice(0, at), query = at < 0 ? "" : url.slice(at + 1);
  if (path === "/player.html") return query ? `/?${query}` : "/";
  if (path === "/" || path === "/index.html") {
    const q = new URLSearchParams(query);
    if (RIG_ASKS.some((k) => q.has(k))) return `/rig.html?${query}`;
  }
  return null;
}

/** Whether another dev server answers (asked without reading the answer: it allows no reading across origins). */
export async function reach(url: string, ms = 2500): Promise<boolean> {
  try { await fetch(url, { mode: "no-cors", cache: "no-store", signal: AbortSignal.timeout(ms) }); return true; } catch { return false; }
}
