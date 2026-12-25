// The show picker's list: which hand-written shows are ready to play. A sheet is listed when it was made for the rig's
// current show version (`show_version`), names its scene, and its track has both a song map and a decoded mix. The
// dev server builds the list (vite.config.ts, GET /api/shows) and the page fills the transport's picker from it.
//
// Beside the shows the picker lists the tours, under a heading of their own: sheets that are not shows (they carry no
// show_version and are never judged as one) but that the owner watches to judge a vocabulary by eye, such as the show
// library's reel and its sweep and drop tours. A sheet is a tour when it names itself one (`tour`: its title in the
// picker); the same map, scene and audio are asked of it (the owner, 2026-11-09: the tours could only be reached by
// their URL).
//
// And under a third heading, "Generated", every analysed track with a song map and a decoded mix (the planner's rules,
// step 3 of the rebuild; the owner, 2026-11-09): picking one asks the dev server to build the show then and there with
// the current planner (GET /api/generate?track=<slug>&seed=<n>), so nothing generated is committed. A generated show is
// deterministic: the track's own hash is its seed by default, the transport shows the seed and the owner may type
// another (the page's `?seed=`), so a verdict with the commit and the seed reproduces what was seen.
//
// SHOW_VERSION is the rig's show format and look as the owner judges shows against it. Bump it when a change to the
// rig or to the sheet format means the shows made before it need revisiting; a sheet records the version it was made
// (or last revised and judged) for, so an older one drops out of the picker until it is brought up to date. The
// planner stamps it the same way once it writes sheets meant for the player.
export const SHOW_VERSION = 1;

/** The fields of a cue sheet the picker reads. */
export interface ShowSheet {
  track?: string;
  map?: string;
  scene?: string;
  show_version?: number;
  /** a tour's title in the picker (a sheet to judge a vocabulary by, not a show) */
  tour?: string;
}

export interface ShowEntry {
  /** the sheet's file name in rig/cues/ without `.json` (the page's `?sheet=`) */
  sheet: string;
  track: string;
  scene: string;
  /** the track's title from analysis/tracks.local.json, else its slug */
  title: string;
}

/** A track the planner can generate a show for (the picker's "Generated" heading). */
export interface GeneratedEntry {
  track: string;
  /** the scene the generated shows are written for */
  scene: string;
  title: string;
}

export interface ShowList {
  version: number;
  shows: ShowEntry[];
  /** every analysed track with a map and a decoded mix, sorted by title: the planner writes its show on demand */
  generated?: GeneratedEntry[];
  /** the tours ready to play, sorted by title (each entry's `title` is the tour's own) */
  tours: ShowEntry[];
  /** the sheets made for this version that cannot play yet, and why */
  skipped: { sheet: string; reason: string }[];
}

/** The ready shows among `sheets` (name -> parsed sheet), sorted by title. `hasMap` and `hasAudio` take a track slug. */
export function listShows(
  sheets: Record<string, ShowSheet>,
  has: { map: (slug: string) => boolean; audio: (slug: string) => boolean },
  titles: Record<string, string> = {},
): ShowList {
  const shows: ShowEntry[] = [];
  const tours: ShowEntry[] = [];
  const skipped: ShowList["skipped"] = [];
  for (const [name, s] of Object.entries(sheets)) {
    const tour = s.show_version === undefined && typeof s.tour === "string" && s.tour.trim() ? s.tour.trim() : null;
    if (s.show_version !== SHOW_VERSION && !tour) continue;
    const m = /^maps\/([a-z0-9-]+)\.json$/.exec(s.map ?? "");
    const track = m?.[1] ?? s.track ?? "";
    if (!m || !track) { skipped.push({ sheet: name, reason: `keyed to "${s.map}", not a maps/<slug>.json song map` }); continue; }
    if (!s.scene) { skipped.push({ sheet: name, reason: "no scene" }); continue; }
    if (!has.map(track)) { skipped.push({ sheet: name, reason: `no maps/${track}.json` }); continue; }
    if (!has.audio(track)) { skipped.push({ sheet: name, reason: `no decoded mix for ${track} in the work dir` }); continue; }
    if (tour) tours.push({ sheet: name, track, scene: s.scene, title: tour });
    else shows.push({ sheet: name, track, scene: s.scene, title: titles[track] ?? track });
  }
  shows.sort((a, b) => a.title.localeCompare(b.title) || a.sheet.localeCompare(b.sheet));
  tours.sort((a, b) => a.title.localeCompare(b.title) || a.sheet.localeCompare(b.sheet));
  return { version: SHOW_VERSION, shows, tours, skipped };
}

/** The page's URL for a show: its scene, sheet and track, keeping the viewer's own settings (resolution, render
 *  options, debug switches) and dropping what belongs to the show it leaves (its loop range). `audio` pre-ticks the
 *  audio box. */
export function showSearch(current: string, show: ShowEntry, audio: boolean): string {
  const p = new URLSearchParams(current);
  for (const k of ["scene", "sheet", "track", "bars", "audio", "gen", "seed"]) p.delete(k);
  p.set("scene", show.scene);
  p.set("sheet", show.sheet);
  p.set("track", show.track);
  if (audio) p.set("audio", "1");
  return `?${p.toString()}`;
}

/** The scene the planner's rules write for (the library binds through its cast). */
export const GENERATED_SCENE = "house";

/** The picker's "Generated" heading: every analysed track (`tracks`, song map slugs) with a map and a decoded mix,
 *  sorted by title. */
export function listGenerated(tracks: string[], has: { map: (slug: string) => boolean; audio: (slug: string) => boolean }, titles: Record<string, string> = {}): GeneratedEntry[] {
  return tracks.filter((t) => has.map(t) && has.audio(t)).map((t) => ({ track: t, scene: GENERATED_SCENE, title: titles[t] ?? t }))
    .sort((a, b) => a.title.localeCompare(b.title) || a.track.localeCompare(b.track));
}

/** The page's URL for a generated show: its scene and track, `gen=1`, and a seed when one is asked for (none: the
 *  track's own hash). Keeps the viewer's own settings, drops the show it leaves (its sheet, its loop range). */
export function generatedSearch(current: string, g: GeneratedEntry, audio: boolean, seed?: number): string {
  const p = new URLSearchParams(current);
  for (const k of ["scene", "sheet", "track", "bars", "audio", "gen", "seed"]) p.delete(k);
  p.set("scene", g.scene);
  p.set("track", g.track);
  p.set("gen", "1");
  if (seed !== undefined) p.set("seed", String(seed >>> 0));
  if (audio) p.set("audio", "1");
  return `?${p.toString()}`;
}
