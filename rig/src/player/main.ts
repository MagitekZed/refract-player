// The player (docs/PLAN.md, Phase 3): a library, playlists, a play queue and the usual transport, with the rig as its
// show view. This page stays up from track to track and owns the audio; the show is the rig page in a frame, reloaded
// for each track and run on this page's clock (rig/src/main.ts, `?embed=1`). A track that has a show starts when the
// show is up; one without a song map yet plays as plain audio on a card at once, and takes its show the moment the
// analysis lands.
//
// The owner, 2026-11-11: "robust features like playlists, and we should consider that adding songs takes a while when
// building the song selector and progress bars, as well as being able to pause and resume (as best as possible)".
import { h, fill, icon, ib, menu, menuOpen, dropMenu, toast, type MenuItem } from "./dom.ts";
import { GROUPS, PAGES, VIEWER, hrefOf, reach } from "../pages.ts";
import { PlayQueue, clock, roughly, type QueueSaved, type Repeat } from "./playqueue.ts";
import { IMPORT_FPS } from "../pace.ts";
import type { Track } from "../../server/library.ts";
import type { Playlist } from "../../server/playlists.ts";
import type { ItemView } from "../../server/importer.ts";
import type { PlayerState } from "../../server/service.ts";
import type { FetchJob } from "../../server/fetch.ts";
import type { Folder, Found } from "../../server/probe.ts";
import type { Cover, DialRange, GameHandle, GameSeat, RigHost, HostDoor, Moment, ShowKey } from "../show-view.ts";
import { VIEWS, DRIVE_CAMERAS, askAs, changeover, clockOf, frameSrc, isView, otherView, restsWhileDriving, viewOf, type Aside, type View, type Watched } from "./views.ts";
import { LEVELS, airSays, levelKept, levelName, type Level } from "../drive/game-level.ts";
import { norm, child, crumbs, stepBack } from "./folders.ts";
import { linkOf, readLink, askOf, switchesOf, mmss } from "./showlink.ts";
import { PLANNER_SWITCHES } from "../planner-switches.ts";
import type { Note } from "../../server/notes.ts";
import type { FreePose } from "../free-camera.ts";

type Tab = "library" | "playlists" | "add" | "import" | "notes";
type Sort = "added" | "title" | "artist";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const audio = $<HTMLAudioElement>("audio"), card = $("card");
/** The show's frame, and the spare behind it, where the other view comes up (views.ts): they change places. */
let frame = $<HTMLIFrameElement>("show"), spare = $<HTMLIFrameElement>("show2");
const STORE = "refract.player.v1";

/** The stages as a listener reads them. */
const STAGE_NAMES: Record<string, string> = {
  prepare: "Decoding the audio", separate4: "Separating the instruments", separate6: "Separating guitar and piano", separate_vocals: "Separating the voice",
  drumsep: "Separating the drum kit", beats: "Finding the beat", structure: "Reading the song's structure", drums_adtof: "Transcribing the drums",
  drums_onsets: "Finding the drum hits", notes_muscriptor: "Transcribing the notes", notes_muscriptor_medium: "Transcribing the notes",
  notes_muscriptor_small: "Transcribing the notes", notes_muscriptor_vocals: "Transcribing the voice", notes_basicpitch: "Tracking the pitches",
  loudness: "Measuring the loudness", harmony: "Reading the harmony", character: "Hearing the character",
};
const stageName = (s: string | null) => (s ? STAGE_NAMES[s] ?? s : "Starting");
/** What a track's import is doing: one stage, or two at a time (the analysis runs the graphics card's stages and the
 *  processor's side by side). */
const doing = (it: { stage: string | null; also?: string[] } | null | undefined) => (it?.also?.length ? `${stageName(it.stage)} and ${stageName(it.also[0]).toLowerCase()}` : stageName(it?.stage ?? null));
/** How long an import still has, as the listener reads it. A stage that has run past what was expected has no
 *  honest number: the page says how long it has been at it, and that it is longer than usual (the owner watched a
 *  bar that stood at 90% with "24 s left" for two minutes while the notes were transcribed beside a playing show). */
const waitText = (it: ItemView | null | undefined): string => {
  if (!it) return "";
  if (!it.late) return it.etaS ? `${roughly(it.etaS)} left` : "";
  const s = it.stages.find((y) => y.status === "running" && y.stage === it.stage);
  const sofar = s?.startedAt ? `${clock(Math.max(0, (Date.now() - s.startedAt) / 1000))} so far, ` : "";
  return `${sofar}longer than usual`;
};

// ---------------------------------------------------------------- state

let S: PlayerState = { tracks: [], playlists: [], queue: { paused: false, pausing: false, running: null, items: [], etaS: 0 }, libraryDir: "", analysis: true, notes: [], scores: {}, fetches: [] };
let byId = new Map<string, Track>();
let loaded = false;
const queue = new PlayQueue();
/** what the audio element holds: the track, and whether it is its decoded mix (the clock a show runs on) or the file */
/** The compare switch, while the owner judges the thing built last: the show as built, and the show in the shed the
 *  hall was (`&club=0`, src/hall.ts CLUB), with every
 *  player in the T-shirt, jeans and boots they all wore (`&wardrobe=0`, src/wardrobe.ts), the DJ riser's strip dark
 *  (`&strip=0`, src/booth-strip.ts), the band's
 *  light not held (`&hold=0`, src/shine.ts: the owner, 2026-11-20, "a bit too much of a 'glow'") and three of the
 *  graphics' leftovers as they were (2026-11-20): every shadow's edge one width (`&penumbra=0`, src/shadows.ts), the
 *  players without their small detail (`&small=0`, src/figure-detail.ts), the haze read column by column
 *  (`&hazesmooth=0`, src/render.ts); the rig page's own words: the planner writes the same show. (The gear's finishes
 *  have no such word: `&finish=cherry` on the rig page is every finish as built.) (It was the hall's and the room's
 *  light's, `&hall=0&ambient=0`, still on the rig page; before them the band's shadows', `&shadows=0`, still on the rig page;
 *  before them the players', `&people=0`, still on the rig page; before them the stage's objects', `&detail=0`, still on the
 *  rig page; before them the fills', `&fills=0`, and before them the landings',
 *  `&arrivals=0&drive=0`, both still on the rig page; before that the holds', the band's shots', the players', the bare stage's, the kit carry's, the cuts on the music's and the note
 *  patterns'; a show without those is still `&holds=0`, `&shots=0`, `&players=0`, `&band=0`, `&carry=0`, `&cuts=0` or
 *  `&patterns=0` on the rig page.)
 *  The words it asks with are the planner's switches (src/planner-switches.ts), passed on by the rig page and by both
 *  of the dev server's endpoints: until 2026-11-18 the player's own knew three of them, and this button wrote the same
 *  show both ways for a library track.
 *  (2026-11-21: the button is the motion pass's, planner/src/library/types.ts MOVES: ten places, the show as built,
 *  without the whole pass, and without one of its moves at a time (`&voiceline=0`, `&contour=0`, `&phrases=0`,
 *  `&stepline=0`, `&lean=0`, `&petals=0&breath=0`, `&heard=0`, `&slide=0`); the planner's words. It was the crowd's, the club's and the
 *  wardrobe's: a show without those is still `&variety=0&club=0&wardrobe=0&strip=0&hold=0&penumbra=0&small=0&hazesmooth=0` on the rig page.)
 *  (2026-11-21, later: the button is the camera's travel, planner/src/library/emit.ts STILL, TRAVEL and HOLD: the show
 *  as built, and the camera as it was (`&travel=0`: no shot travelling along its track or up its crane, the caps on one
 *  shot 45/36/30 s). The motion pass's are still `&voiceline=0&contour=0&stepline=0&phrases=0&lean=0&petals=0&breath=0&heard=0&slide=0`
 *  on the rig page, one at a time or all.)
 *  (2026-11-21, later still: a cutaway comes back somewhere new, planner/src/library/emit.ts RETURNS: as built, the
 *  returns as they were (`&returns=0`: back to the shot it left), and the camera as it was before both (`&returns=0&travel=0`).)
 *  (2026-11-21, the last of the day's camera: the balcony's corners, the release after a drop (its reveal and a build's
 *  snap) and the glimpses of the band, each off in turn, then the camera as it was before the day (`&returns=0&travel=0&reveal=0&snap=0&corners=0&glimpses=0`); the
 *  returns alone are still `&returns=0` on the rig page.)
 *  (2026-12-04: the button is the singer's shot's, planner/src/rules/shots.ts `bandShotsOf` singerFirst: as built, and
 *  the band's shots by their ranks alone (`&singershot=0`). The burst's is still `&burst=0` on the rig page.)
 *  (2026-12-03, last: the button was the burst's, planner/src/reading/sections.ts BURST: as built, and every short
 *  voiceless stretch of a sung song a breakdown however loud (`&burst=0`). The ending's is still `&ending=0` on the rig
 *  page.)
 *  (2026-12-03, later: the button was the ending's, planner/src/reading/sections.ts `climbs` and rules/camera.ts
 *  ENDING: as built, and the climb into a louder end read in pieces, the last chorus crowned (`&ending=0`). The sung
 *  opening's is still `&singer=0` on the rig page.)
 *  (2026-12-03: the button was the sung opening's, planner/src/reading/sections.ts SINGER: as built, and the voice over
 *  the drums before the band's arrival read as the intro as before (`&singer=0`). The held breaks' are still `&held=0`
 *  on the rig page.)
 *  (2026-11-29: the button was the held breaks', planner/src/reading/sections.ts HOLDS and rules/passages.ts: as
 *  built, and every break dark as before (`&held=0`: a breath or a glimmer where the music plays on). The toms' are
 *  still `&drums=0` on the rig page.)
 *  (2026-11-28: the button was the toms', planner/src/rules/drums.ts: as built, and the shows on the kick as they were
 *  where the toms carry the groove (`&drums=0`). The band's spots are still `&bandlight=0` on the rig page.)
 *  (2026-11-22: the button was the band's follow spots', planner/src/rules/band-light.ts: as built, and the spots as
 *  the rig drove them (`&bandlight=0`: a fifth of their light, dimmed with the room). The hand-over's and the
 *  stand-ins' are still `&handover=0&rests=0` on the rig page, one at a time or both.)
 *  (2026-11-21, late: the button was the hand-over's and the stand-ins', planner/src/reading/handover.ts and
 *  planner/src/rules/rests.ts: as built, the lead never handed over (`&handover=0`), no stand-ins (`&rests=0`), and
 *  both as before.)
 *  (2026-11-21, later in the evening: the button was the stand-ins', planner/src/rules/rests.ts: as built, and every
 *  light that follows a part dark or still through the part's rests (`&rests=0`). The picking's is still `&picking=0` on
 *  the rig page.)
 *  (2026-11-21, the evening: the button was the picking's, planner/src/reading/signal.ts `pickedNotes`: as built, and a
 *  picked guitar's stacks played whole (`&picking=0`: a line on a stack's top note, keys on every note of it). The
 *  camera's are still `&returns=0&travel=0&reveal=0&snap=0&corners=0&glimpses=0` on the rig page, one at a time or all.)
 */
const COMPARE = [
  { label: "As built", ask: "", says: "As built: a singer the camera never showed gets a shot of their own", status: "" },
  { label: "Singer shot: off", ask: "&singershot=0", says: "The band's shots by their ranks alone, as before", status: ", singer shot off" },
];
let cur: { id: string; clock: "mix" | "source" } | null = null;
/** what a frame holds: the track, the seed asked for, the view, and how far it got */
type Show = { id: string; seed: string; view: View; /** the compare switch's place it was written at (ui.compare) */ compare: number; /** the planner's switches it was asked with (`&held=0...`) */ ask: string; state: "loading" | "ready" | "failed"; error?: string; seedUsed?: number | null; label?: string; since: number; tookMs?: number };
let show: Show | null = null;
/** the other view of the same song, coming up in the spare frame to take over from the one in front */
let coming: { show: Show; timer: ReturnType<typeof setTimeout> } | null = null;
/** the one that was taken over from, in the spare frame: fading off the one now in front at first, then out of sight and
 *  at rest at the time it stopped (`at`), had back by a switch back (`waking`: drawn again, about to be the show) */
let kept: { show: Show; at: number; waking: boolean; /** a game left on its card, not begun */ card: boolean } | null = null;
let fading: ReturnType<typeof setTimeout> | null = null;
/** the music held for its show: the track that starts when the frame says the show is up */
let waiting: { id: string; timer?: ReturnType<typeof setTimeout>; /** asked to play while it was to be watched, and not driven */ watched: boolean } | null = null;
/** the place a loaded track is being put at, until its audio has taken it: it is what is saved meanwhile, so a page
 *  that goes away before the audio is ready (two reloads in a row, when the dev server restarts) keeps the place */
let placing: number | null = null;
/** the last sitting was playing and this page has not yet loaded its track: saved again as playing meanwhile */
let resuming = false;
let errors = 0;
const ui = {
  tab: "library" as Tab, drawer: false, upnext: false, search: "", sort: "added" as Sort, playlist: null as string | null,
  path: "", folder: null as Folder | null, picked: new Set<string>(), busy: false, walking: null as string | null,
  seeds: {} as Record<string, string>, volume: 1, muted: false, immersive: false, armed: null as string | null, renaming: false,
  debug: false,
  compare: 0,
  /** a show asked for one track with switches of its own (a note's, a link's), until another track or the compare
   *  button; and a camera to hold on it once it is up */
  ask: null as { id: string; ask: string } | null,
  hold: null as { id: string; cam: string | null; level?: Level } | null,
  /** a moment of the song the game was asked for at (a note's, a link's): it goes on from there, and not from its card */
  part: null as { id: string; t: number } | null,
  /** the camera chosen from the menu (C): a house camera's or a player's preset, "free", or null for the director's;
   *  kept from song to song, and the free camera's place with it; each view its own */
  cams: { concert: null, drive: null, game: null } as Record<View, string | null>,
  free: null as FreePose | null,
  /** what a song is shown as (V): kept from song to song */
  view: "concert" as View,
  /** the view last watched: where V goes back to from the game */
  watched: "concert" as Watched,
};
/** The view on the screen: the show in front's, which is not the one asked for while that one is coming up. */
const viewNow = (): View => show?.view ?? ui.view;
/** The camera chosen on it. */
const cam = (): string | null => ui.cams[viewNow()];

function save(): void {
  try {
    localStorage.setItem(STORE, JSON.stringify({ queue: queue.save(), t: placing ?? (audio.currentTime || 0), tab: ui.tab, sort: ui.sort, path: ui.path, seeds: ui.seeds, volume: ui.volume, muted: ui.muted, debug: ui.debug, compare: ui.compare, cam: ui.cams.concert, driveCam: ui.cams.drive, view: ui.view, watched: ui.watched, free: freeNow(), playing: wantsPlay() || resuming, at: Date.now() }));
  } catch { /* a full or closed store: the session still plays */ }
}
/** How long after the page went away a page coming back is still the same sitting (a reload): it plays on. */
const SAME_SITTING_MS = 20000;
function restore(): { t: number; resume: boolean } {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) ?? "null") as { queue?: QueueSaved; t?: number; tab?: Tab; sort?: Sort; path?: string; seeds?: Record<string, string>; volume?: number; muted?: boolean; debug?: boolean; compare?: number; playing?: boolean; at?: number } | null;
    if (!s) return { t: 0, resume: false };
    queue.restore(s.queue);
    if (s.tab && ["library", "playlists", "add", "import", "notes"].includes(s.tab)) ui.tab = s.tab;
    if (s.sort && ["added", "title", "artist"].includes(s.sort)) ui.sort = s.sort;
    ui.path = typeof s.path === "string" ? s.path : "";
    ui.seeds = s.seeds && typeof s.seeds === "object" ? s.seeds : {};
    ui.volume = typeof s.volume === "number" ? Math.max(0, Math.min(1, s.volume)) : 1;
    ui.muted = !!s.muted;
    ui.debug = !!s.debug;
    ui.compare = typeof s.compare === "number" && s.compare >= 0 && s.compare < COMPARE.length ? Math.floor(s.compare) : 0;
    const cs = s as { cam?: unknown; driveCam?: unknown; view?: unknown; watched?: unknown; free?: unknown };
    ui.cams.concert = typeof cs.cam === "string" && /^[a-z0-9@-]+$/i.test(cs.cam) ? cs.cam : null;
    ui.cams.drive = typeof cs.driveCam === "string" && cs.driveCam in DRIVE_CAMERAS ? cs.driveCam : null;
    if (isView(cs.view)) ui.view = cs.view;
    ui.watched = cs.watched === "drive" || (cs.watched === undefined && cs.view === "drive") ? "drive" : "concert";
    ui.free = isPose(cs.free) ? cs.free : null;
    // a page that went away while it played and is back at once was reloaded (on the dev server, a change to the
    // player's own code does that): it plays on
    return { t: typeof s.t === "number" && s.t > 0 ? s.t : 0, resume: !!s.playing && typeof s.at === "number" && Date.now() - s.at < SAME_SITTING_MS };
  } catch { return { t: 0, resume: false }; }
}

// ---------------------------------------------------------------- the server

async function api<T = PlayerState>(route: string, body?: unknown): Promise<T> {
  const r = await fetch(`/api/player/${route}`, body === undefined ? undefined : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error ?? `${route}: ${r.status}`);
  return j;
}
/** Ask for a change and take the state it answers with. */
async function act(route: string, body: unknown): Promise<PlayerState | null> {
  try { const s = await api<PlayerState>(route, body); if (Array.isArray(s.tracks)) apply(s); return s; } catch (e) { toast((e as Error).message, true); return null; }
}

function apply(next: PlayerState): void {
  const was = cur ? byId.get(cur.id)?.status : undefined;
  // a fetch that has finished, or failed, since the last word: say so
  const before = new Map((S.fetches ?? []).map((f) => [f.id, f.state]));
  for (const f of next.fetches ?? []) {
    const prev = before.get(f.id);
    if (!prev || prev === f.state) continue;
    if (f.state === "done") toast(`${f.title} is in the library: its show is on the import queue`);
    else if (f.state === "failed") toast(`Could not fetch ${f.title}: ${f.error ?? "the fetch did not finish"}`, true);
  }
  // (a server that was up before the scores were kept has none to say)
  S = { ...next, scores: next.scores ?? {} };
  byId = new Map(S.tracks.map((t) => [t.id, t]));
  loaded = true;
  // tracks that left the library leave the play queue
  const gone = [...new Set(queue.items)].filter((id) => !byId.has(id));
  let lost = false;
  for (const id of gone) lost = queue.drop(id) || lost;
  if (cur && !byId.has(cur.id)) lost = true;
  if (lost) load(queue.current, { play: wantsPlay() });
  // the analysis landed while the track plays: from the file to its decoded mix at the same place, and the show comes up
  const t = cur ? byId.get(cur.id) : undefined;
  if (cur && t && t.status === "ready" && cur.clock === "source") {
    const at = audio.currentTime, playing = !audio.paused;
    cur = { id: t.id, clock: "mix" };
    audio.src = audioUrl(t);
    audio.addEventListener("loadedmetadata", () => { seekTo(at); if (playing) audio.play().catch(() => {}); }, { once: true });
    if (was && was !== "ready") toast(`The show for ${t.title} is ready`);
    syncShow();
  }
  // (an import that has begun wants the card's memory: the show left behind goes)
  if (S.queue.running && kept && resting(spare)) clearBehind();
  if (ui.playlist && !S.playlists.some((p) => p.id === ui.playlist)) ui.playlist = null;
  takeLink();
  render();
}

// ---------------------------------------------------------------- playing

const audioUrl = (t: Track) => `/api/player/audio/${t.id}?c=${t.status === "ready" ? "mix" : "source"}`;
const current = (): Track | undefined => (cur ? byId.get(cur.id) : undefined);
const seedOf = (id: string) => (ui.seeds[id] ?? "").trim();

/** Put a track in the audio element (null: nothing), at a place, playing or not, and bring its show up. */
function load(id: string | null, o: { play: boolean; at?: number; /** a moment asked for with a view of its own: playMoment */ moment?: boolean }): void {
  holdOff();
  unseat();
  placing = null;
  const t = id ? byId.get(id) : undefined;
  if (ui.ask && ui.ask.id !== t?.id) ui.ask = null;
  if (!o.moment) ui.hold = ui.part = null;
  if (!t) { cur = null; audio.removeAttribute("src"); audio.load(); syncShow(); render(); save(); return; }
  cur = { id: t.id, clock: t.status === "ready" ? "mix" : "source" };
  audio.src = audioUrl(t);
  seeks++;
  // (the game has a song from its start, on its card, but for a moment of it asked for)
  const carded = ui.view === "game" && t.status === "ready" && !ui.part, at = carded ? 0 : o.at ?? 0;
  placing = at > 0 ? at : null;
  if (at > 0) audio.addEventListener("loadedmetadata", () => { seekTo(Math.min(at, Math.max(0, (audio.duration || at) - 1))); placing = null; }, { once: true });
  syncShow();
  if (carded && gameUp()) toCard(); else if (o.play) play();
  mediaMeta(t);
  render();
  save();
}

/** How long the music waits for a show that is slow to come up before it starts without it. */
const SHOW_WAIT_MS = 15000;
/** Playing, or about to: music held for its show counts. */
function wantsPlay(): boolean { return !!waiting || (!!cur && !audio.paused && !audio.ended && !seat?.hush); }
function holdOff(): void { if (waiting) { clearTimeout(waiting.timer); waiting = null; } }
/** The music, now. */
function start(): void {
  holdOff();
  // the game begun: the song is its own from here (not where another view is on its way in its place)
  // (its page has stood at the start, wherever the seek bar was moved to meanwhile: it is told to look again)
  if (seat && ui.view === "game") { if (seat.hush) atCard(); seat = null; seeks++; }
  audio.play().catch((e) => { if ((e as Error).name !== "AbortError") toast("Press play to start: the browser wants a click first"); });
  render();
}
/** Start the music: at once, or when its show is up where the track has one still loading (the owner, 2026-11-12: "it
 *  takes a moment to load the show, but the music starts playing immediately. we should adjust that so that it can load
 *  the show first. the exception being if a show is still being imported"). A track with no show yet has nothing to
 *  wait for; a show that fails, or is not up within SHOW_WAIT_MS, does not keep the music. The game does, however long it
 *  takes: there is no playing it without its cars, and once up it waits for the player. */
function play(): void {
  const t = current();
  if (!t) return;
  if (!(t.status === "ready" && show && show.id === t.id && show.state === "loading")) return start();
  if (waiting?.id === t.id) return;
  holdOff();
  waiting = { id: t.id, watched: show.view !== "game", timer: show.view === "game" ? undefined : setTimeout(() => { if (waiting?.id === t.id) start(); }, SHOW_WAIT_MS) };
  render();
}
/** Music held for a show that another view is loaded in the place of: held for that one, for as long as that one is waited for. */
function holdAgain(): void {
  const was = waiting;
  if (!was) return;
  holdOff(); play();
  if (waiting && was.watched) (waiting as typeof was).watched = true;
}
function pause(): void { holdOff(); audio.pause(); render(); }
/** Stop: nothing playing, and no show in the frame. A paused show is still drawn, every frame, and the card is still
 *  busy with it (the owner, 2026-11-14: "even a paused show seems to still have the gpu in use. i had a show paused
 *  and a 5 minute song still took 7 minutes to import, so need to be able to clear the screen"). The play queue keeps
 *  its place: play starts its track again from the top. */
function stop(): void { load(null, { play: false }); }

/** The song's place moved, by this page or the game: the game must know that from the song going on (show-view.ts). */
let seeks = 0;
function seekTo(t: number): void { audio.currentTime = t; seeks++; }
/** How loud the song is, as a share of the player's volume: the game turns it down at a crash and as the lights go out, and
 *  what was playing goes down as the game comes up. */
let loud = 1;
function setVolume(): void { audio.volume = Math.max(0, Math.min(1, ui.volume * loud)); }
/** The song as it is: its own speed, and as loud as the player's volume. */
function untape(): void { loud = 1; setVolume(); if (audio.playbackRate !== 1) audio.playbackRate = 1; audio.preservesPitch = true; }

// ---------------------------------------------------------------- the game's turn

/** The game in front waits on its card for the player: where the song was when it took over (null: at its start already),
 *  and the sound of that going down while it does. Null once the song has begun there, and in any other view. */
let seat: { aside: Aside | null; hush: ReturnType<typeof setInterval> | null } | null = null;
/** How long what was playing takes to go down: with the picture (FADE_MS). */
const HUSH_MS = 700;
/** The game on the screen and up; and it alone while it is what is wanted: once another view has been asked for it has no
 *  more say over the song, though it stays in front till that one is there. */
const gameIn = (): GameHandle | null => (show?.view === "game" && show.state === "ready" && show.id === cur?.id ? rigOf()?.game ?? null : null);
const gameUp = (): GameHandle | null => (ui.view === "game" ? gameIn() : null);
/** The game has come up, or its song is loaded again: it waits on its card at the song's start. */
function toCard(): void {
  // (about to play counts: held for a view that the game was asked for in the place of)
  const going = !audio.paused && !audio.ended, held = !!waiting?.watched, was = seat?.aside ?? null;
  holdOff();
  if (seat?.hush) clearInterval(seat.hush);
  const mine: NonNullable<typeof seat> = (seat = { aside: cur && (going || held || audio.currentTime > 0.5) ? { id: cur.id, t: placing ?? audio.currentTime, playing: going || held } : was, hush: null });
  if (!going) return atCard();
  const since = performance.now();
  mine.hush = setInterval(() => { const left = 1 - (performance.now() - since) / HUSH_MS; if (left <= 0) atCard(); else { loud = left * left; setVolume(); } }, 30);
  render();
}
function atCard(): void {
  // (where it was heard last is where it goes on)
  if (seat?.hush) { clearInterval(seat.hush); seat.hush = null; if (seat.aside && !audio.ended) seat.aside.t = audio.currentTime; }
  audio.pause(); seekTo(0); untape(); render();
}
/** Another view wanted while the game waits on its card: the song is as it was again at once, at the place it had and
 *  playing if it did, and the card stands until that view is up. (Of a game that was begun, the song goes on from where
 *  it is.) */
function giveBack(): void {
  // (one winding down is let go too)
  if (!seat) return untape();
  const { aside, hush } = seat;
  if (hush) clearInterval(hush);
  seat = { aside: null, hush: null };
  untape();
  // (where its sound was still going down it was never away)
  if (!hush && aside && aside.id === cur?.id) { seekTo(aside.t); if (aside.playing) start(); }
}
/** The game has the song no more: nothing of its is left on it. */
function unseat(): void { if (seat?.hush) clearInterval(seat.hush); seat = null; untape(); }
/** A song is being driven: this page's controls are put away, and most of its keys (views.ts: restsWhileDriving). */
let driving = false;
function renderDriving(): void {
  const on = !seat && !audio.paused && !audio.ended && gameUp()?.now().over === false;
  if (on !== driving) {
    driving = on;
    document.body.classList.toggle("driving", on);
    if (on) { document.body.classList.remove("awake"); dropMenu(); closeSettings(); }
  }
  // (the mouse's arrow over the show is that page's own)
  for (const el of [frame, spare]) { const root = pageOf(el)?.document?.documentElement; if (root) root.style.cursor = asleep() ? "none" : ""; }
}
/** A frame's page, where it can be had. */
function pageOf(el: HTMLIFrameElement): Window | null { try { const w = el.contentWindow; return w?.document ? w : null; } catch { return null; } }

/** The planner's switches a track's show is asked with: a note's or a link's for it, else the compare button's. */
const askFor = (id: string) => (ui.ask?.id === id ? ui.ask.ask : COMPARE[ui.compare].ask);

/** How long the show in front takes to fade off the one that takes over from it (index.html: #stage .leaving), and the
 *  frames a second the one that leaves is drawn at while the other comes up and while it fades: the two share the card
 *  (measured 2026-12-19, Get Lucky: the drive up behind the concert in 5.9 s, 7.3 without). */
const FADE_MS = 900, LEAVING_FPS = 45;
/** How long the other view may take to come up behind the one in front before it is given up. */
const COMING_MS = 60000;

/** The frame holds the current track's show, or nothing where it has none yet; another view of it comes up behind the
 *  one in front, or is still there (views.ts). */
function syncShow(): void {
  const t = current();
  if (!t || t.status !== "ready") { clearBehind(); if (show) { show = null; frame.src = "about:blank"; } return; }
  const want = askAs({ id: t.id, slug: t.slug, seed: seedOf(t.id), ask: askFor(t.id), view: ui.view });
  const next = changeover(show, coming ? { what: "coming", show: coming.show } : kept ? { what: "kept", show: kept.show } : null, want, !S.queue.running);
  if (next.drop) clearBehind();
  if (next.do === "keep") { if (kept) kept.waking = false; return; }
  freeNow();
  if (next.do === "back") return haveBack();
  const made: Show = { id: t.id, seed: want.seed, view: want.view, compare: ui.compare, ask: want.ask, state: "loading", since: performance.now() };
  if (next.do === "behind") { coming = { show: made, timer: setTimeout(() => comingFailed("it did not come up in a minute"), COMING_MS) }; spare.src = frameSrc(want); }
  else {
    const was = show;
    show = made; frame.src = frameSrc(want);
    if (was?.view === "game") { if (made.view === "game") untape(); else unseat(); }
    holdAgain();
  }
}
/** The spare frame let go, whatever it holds. */
function clearBehind(): void {
  if (coming) { clearTimeout(coming.timer); coming = null; } else if (!kept) return;
  kept = null;
  if (fading !== null) { clearTimeout(fading); fading = null; }
  spare.classList.remove("leaving");
  spare.src = "about:blank";
}
/** The view that was coming would not: the one in front stays, and is the one chosen again. */
function comingFailed(why: string): void {
  if (!coming) return;
  const name = viewOf(coming.show.view).name.toLowerCase();
  clearBehind();
  if (show) ui.view = show.view;
  ui.part = ui.hold = null;
  if (seat && gameUp()) toCard();
  save(); render();
  toast(`The ${name} could not start: ${why}`, true);
}
/** The show that was left, had back: on the clock again, and in front once it has drawn the moment the song is at (and
 *  once it has faded, where it is had back while it still does). */
function haveBack(): void {
  if (!kept || kept.waking) return;
  kept.waking = true;
  // (the game had back begins again: its place is the song's start, wherever it was left)
  if (kept.show.view === "game") seeks++;
  if (fading === null) bringBack();
}
function bringBack(): void {
  const k = kept, win = spare.contentWindow;
  let n = 0;
  const up = () => { if (n < 0 || kept !== k || !k?.waking) return; n = -1; takeOver(k.show); settle(); render(); };
  const tick = () => { if (n < 0) return; if (++n >= 4) up(); else win?.requestAnimationFrame(tick); };
  win?.requestAnimationFrame(tick);
  setTimeout(up, 250);
}
/** The one behind is up: it is the show now, and the one that was fades off it and is kept. */
function takeOver(next: Show): void {
  if (coming) clearTimeout(coming.timer);
  const old = frame, left = show, held = document.activeElement === old;
  coming = null;
  frame = spare; spare = old; show = next;
  kept = left ? { show: left, at: audio.currentTime, waking: false, card: left.view === "game" && !!seat } : null;
  old.classList.remove("front"); frame.classList.remove("leaving"); frame.classList.add("front"); old.classList.add("leaving");
  // (the keys go to whichever page has the focus: the one that leaves must not keep them)
  if (held) frame.contentWindow?.focus();
  fading = setTimeout(endFade, FADE_MS + 60);
  if (left?.view === "game" && next.view !== "game") unseat();
}
/** The show in front is up, loaded or had back: the camera chosen from the menu, then what a note or a link asked of it, the
 *  camera or the level it was taken with; and the game at the moment asked for, or on its card. */
function settle(): void {
  const { hold, part } = ui, on = wantsPlay();
  ui.hold = ui.part = null;
  applyCam();
  if (hold?.cam) rigOf()?.camera(hold.cam);
  const game = gameUp();
  if (!game) return;
  if (hold?.level) game.set({ level: hold.level });
  if (!part) return toCard();
  // (playing or not as it is wanted by now: the wait may have been called off, or a press of play have come first)
  holdOff(); seekTo(part.t);
  if (on) start(); else pause();
}
/** Faded: the one that left is out of sight now, under the one in front; it rests there, or goes where an import wants
 *  the card's memory. */
function endFade(): void {
  if (fading === null) return;
  clearTimeout(fading);
  fading = null;
  spare.classList.remove("leaving");
  if (!kept) return;
  kept.at = seat?.aside?.t ?? audio.currentTime;
  if (kept.waking) bringBack(); else if (S.queue.running) clearBehind();
}
/** Show the songs as this view. */
function setView(v: View): void {
  if (v === ui.view) return;
  if (ui.view !== "game") ui.watched = ui.view;
  ui.view = v;
  // (what a note asked for goes with the view it asked for)
  ui.hold = ui.part = null;
  if (v !== "game") giveBack();
  save(); syncShow();
  // (back to the game before the other view had come: on its card again, where the song had gone on without it)
  if (v === "game" && seat && gameUp()) toCard();
  render();
  // (with the controls put away nothing else says that it was heard)
  if (ui.immersive && coming) toast(`${viewOf(v).name}, coming up`);
}

/** What this page has been asked since it opened (a key, a click, a dial moved). A paused show at rest is not drawn
 *  (rig/src/pace.ts) until something may have changed its picture, and any of these may have: the debug mode and its
 *  keys, a panel opening over the stage. A seek and another seed are seen without it. */
let touches = 0;
for (const ev of ["keydown", "pointerdown", "pointerup", "input", "change"]) window.addEventListener(ev, () => { touches++; }, { capture: true, passive: true });

/** What the show views hear from this page (src/show-view.ts): each frame's page its own, by the frame it is in. */
const showIn = (el: Element): Show | null => (el === frame ? show : coming?.show ?? kept?.show ?? null);
/** The frame behind at rest: the show in it left there, not fading and not on its way back. */
const resting = (el: Element): boolean => el === spare && !!kept && fading === null && !kept.waking;
const hostFor = (el: HTMLIFrameElement): RigHost => ({
  clock: () => {
    const s = showIn(el), front = el === frame;
    return {
      ...clockOf({
        view: s?.view ?? "concert", ready: s?.state === "ready", place: resting(el) ? "resting" : front ? "front" : coming || kept?.waking ? "coming" : "leaving",
        live: !!cur && !!s && s.id === cur.id && cur.clock === "mix", at: kept?.at ?? 0, card: front ? !!seat : !!kept?.card, hush: !!seat?.hush, aside: seat?.aside?.t ?? null,
        song: { t: audio.currentTime, playing: !audio.paused && !audio.ended, ended: audio.ended },
      }),
      seeks,
    };
  },
  ready: (info) => host.ready(info, el),
  failed: (message) => host.failed(message, el),
  key: (e) => onKey(e),
  pointer: () => { dropMenu(); },
  // fewer frames while a track is being analysed: the analysis needs the card too (the owner: "lets go with 33 fps");
  // and of a show that another is taking over from
  // (a song being driven has more: at 33 the steering is a step behind the hand)
  fps: () => (S.queue.running ? (driving && el === frame ? GAME_FPS : IMPORT_FPS) : (el === frame && coming) || (el === spare && kept && !kept.waking) ? LEAVING_FPS : 0),
  // (nothing asked of this page is asked of a show at rest behind)
  touched: () => (resting(el) ? -1 : touches),
  debug: () => {
    if (!ui.debug) return null;
    // how far this page's chrome covers the stage: nothing while the page is asleep (H)
    return { top: asleep() ? 0 : $("top").offsetHeight, bottom: asleep() ? 0 : $("bar").offsetHeight, left: ui.drawer ? $("drawer").offsetWidth : 0, right: ui.upnext ? $("upnext").offsetWidth : 0 };
  },
  cover: () => covers(),
  game: seatFor(el),
});
/** The controls put away, by hand (H) or while a song is driven, and the mouse at rest. */
const asleep = (): boolean => (ui.immersive || driving) && !document.body.classList.contains("awake");
/** What this page covers of the stage: its bars, the views' switch under them in the debug mode, the panels. */
const covers = (): Cover => {
  const views = $("views");
  return { top: asleep() ? 0 : Math.max($("top").offsetHeight, views.offsetTop + views.offsetHeight), bottom: asleep() ? 0 : $("bar").offsetHeight, left: ui.drawer && !driving ? $("drawer").offsetWidth : 0, right: ui.upnext && !driving ? $("upnext").offsetWidth : 0 };
};
/** The frames a second a song is driven at while an import has the card too. */
const GAME_FPS = 60;
/** The game's hold on the song: only the show in front has it, and not while it waits on its card for the song to be its own. */
function seatFor(el: HTMLIFrameElement): GameSeat {
  const mine = () => el === frame && !!gameUp();
  return {
    mine,
    play: (on) => { if (!mine()) return; if (on) start(); else pause(); },
    seek: (t) => { if (mine()) seekTo(t); },
    tape: (rate, l) => {
      if (!mine() || seat) return;
      if (loud !== l) { loud = l; setVolume(); }
      const to = Math.max(0.07, Math.min(1, rate));
      // (slowed down it goes down in pitch too, as a tape does)
      if (audio.playbackRate !== to) { audio.preservesPitch = to === 1; audio.playbackRate = to; }
    },
    song: audio,
    volume: () => (mine() && !audio.muted ? ui.volume : 0),
    next: () => { const n = queue.upcoming()[0]; return (n && byId.get(n.id)?.title) || null; },
    skip: () => { if (mine()) next(false); },
    changed: () => { if (el === frame) render(); },
  };
}
const hosts = new Map<Element, RigHost>([[frame, hostFor(frame)], [spare, hostFor(spare)]]);
const host = {
  of: (el) => (el ? hosts.get(el) ?? null : null),
  /** a show is up, in this frame */
  ready: (info: Parameters<RigHost["ready"]>[0], el: Element) => {
    const t = current(), s = showIn(el);
    if (!s || !t || info.track !== t.slug || s.id !== t.id) return;
    s.state = "ready"; s.seedUsed = info.seed; s.label = info.label; s.tookMs = performance.now() - s.since; errors = 0;
    if (el !== frame) { if (!coming) return; takeOver(s); }
    settle();
    // the music was waiting for this (the game's waits for the player)
    if (waiting?.id === t.id) start(); else render();
  },
  failed: (message: string, el: Element) => {
    const why = message.split("\n").slice(0, 3).join(" ").slice(0, 300);
    if (el !== frame) return comingFailed(why);
    if (!show) return;
    show.state = "failed"; show.error = why;
    // no show after all: the music does not wait for it
    if (waiting) start(); else render();
  },
} satisfies HostDoor & Record<string, unknown>;
(window as unknown as { __refractHost: typeof host }).__refractHost = host;

function playFrom(ids: string[], index: number): void { queue.set(ids, index); errors = 0; load(queue.current, { play: true }); }
function toggle(): void {
  if (!cur) { const first = queue.current ?? shown()[0]?.id; if (first) { if (!queue.current) queue.set(shown().map((t) => t.id), 0); load(queue.current ?? first, { play: true }); } return; }
  if (wantsPlay() && !gameUp()?.now().over) pause(); else playOn();
}
/** Play pressed: the song goes on; one whose result is up is played again (it may still be running out). */
function playOn(): void { const game = gameUp(); if (game?.now().over) game.again(); else play(); }
function next(ended = false): void {
  const id = queue.next(ended);
  if (id) load(id, { play: true });
  else { pause(); if (ended) seekTo(0); }
}
function prev(): void {
  if (audio.currentTime > 3 || queue.index <= 0 && queue.repeat !== "all") { seekTo(0); return; }
  const id = queue.prev();
  if (id) load(id, { play: true });
}
function seekBy(s: number): void { if (cur && Number.isFinite(audio.duration)) seekTo(Math.max(0, Math.min(audio.duration - 0.25, audio.currentTime + s))); }

// (a song that was played has its result up, and waits for the player to go on)
audio.addEventListener("ended", () => { if (gameUp()) render(); else next(true); });
audio.addEventListener("error", () => {
  if (!cur || !audio.getAttribute("src")) return;
  const t = current();
  toast(`${t?.title ?? "That track"} would not play${t && !t.source ? ": its file is not known on this machine" : ""}`, true);
  // step past a track that will not play, but never spin through a queue of them
  if (++errors <= 3 && queue.upcoming().length) next(false); else render();
});
for (const ev of ["play", "pause", "loadedmetadata", "durationchange"]) audio.addEventListener(ev, () => renderBarLive());
// (a volume the game or its coming up moves, many times a second, is nothing the bar shows)
audio.addEventListener("volumechange", () => { if (loud === 1) renderBarLive(); });
audio.addEventListener("timeupdate", () => renderTime());
setInterval(() => { if (cur && !audio.paused) save(); }, 5000);
window.addEventListener("beforeunload", save);

function mediaMeta(t: Track): void {
  if (!("mediaSession" in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: t.album, artwork: [{ src: `/api/player/cover/${t.id}`, type: "image/png" }] });
}
if ("mediaSession" in navigator) {
  const set = (a: MediaSessionAction, f: () => void) => { try { navigator.mediaSession.setActionHandler(a, f); } catch { /* an action this browser has not */ } };
  set("play", () => playOn()); set("pause", () => pause());
  set("nexttrack", () => next(false)); set("previoustrack", () => prev());
}

// ---------------------------------------------------------------- keys

function onKey(e: ShowKey): boolean {
  if (e.altKey || e.metaKey) return false;
  // a menu open: Escape closes it and the other keys wait, as on this page (the keys the show page passes up)
  if (menuOpen()) { if (e.code === "Escape") dropMenu(); return true; }
  const k = e.key.toLowerCase();
  // the game's own first (steering, R, B), and while a song is driven little else: Escape stops it there
  const game = gameUp();
  if (game && (game.key(e) || (driving && restsWhileDriving(e)))) return true;
  // (being left it is still steered, till the other view is there: those keys do not seek under it)
  const left = !game && !e.ctrlKey && /^(Arrow(Left|Right)|Key[AD])$/.test(e.code) ? gameIn() : null;
  if (left) { left.key(e); return true; }
  if (driving && e.code === "Escape") { pause(); return true; }
  // (held down it is one press)
  if (e.code === "Space") { if (!e.repeat) toggle(); }
  else if (e.code === "ArrowRight") { if (e.ctrlKey) next(false); else seekBy(e.shiftKey ? 30 : 5); }
  else if (e.code === "ArrowLeft") { if (e.ctrlKey) prev(); else seekBy(e.shiftKey ? -30 : -5); }
  else if (e.ctrlKey) return false;
  else if (k === "n") next(false);
  else if (k === "p") prev();
  else if (k === "l") { ui.drawer = !ui.drawer; render(); }
  else if (k === "q") { ui.upnext = !ui.upnext; render(); }
  else if (k === "h") setImmersive(!ui.immersive);
  else if (k === "m") { ui.muted = !ui.muted; audio.muted = ui.muted; save(); }
  else if (k === "f") fullscreen();
  else if (k === "d") setDebug(!ui.debug);
  else if (k === "x") stop();
  else if (k === "v") setView(otherView(ui.view, ui.watched));
  else if (k === "r") setView("game");
  else if (k === "o") { if (ui.view === "concert") nextBeams(); }
  else if (k === "g") openNote();
  else if (k === "c") { if (viewNow() === "game") toast("The game has a camera of its own: its height is in its settings"); else if (cam() === "free") setCam(null); else cameraMenu(document.getElementById("cambtn") ?? { x: window.innerWidth - 60, y: 50 }); }
  else if (e.code === "Escape") { if (settings) closeSettings(); else if (cam() === "free") setCam(null); else if (ui.immersive) setImmersive(false); else if (ui.drawer || ui.upnext) { ui.drawer = ui.upnext = false; render(); } else if (cam()) setCam(null); else return false; }
  else return ui.debug && rigKey(k);
  return true;
}
window.addEventListener("keydown", (e) => {
  const el = e.target as HTMLElement;
  if (el instanceof HTMLInputElement && el.type !== "range" || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement || menuOpen()) return;
  // flying, the movement keys are the free camera's (W A S D, E and Q, Shift), not this page's
  if (cam() === "free" && !e.ctrlKey && !e.altKey && !e.metaKey && rigOf()?.freeKey?.(e.code, true)) { e.preventDefault(); return; }
  if (onKey(e)) e.preventDefault();
});
window.addEventListener("keyup", (e) => { if (cam() === "free") rigOf()?.freeKey?.(e.code, false); });
window.addEventListener("blur", () => rigOf()?.freeRelease?.());
function fullscreen(): void { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else document.documentElement.requestFullscreen().catch(() => {}); }
let wake: ReturnType<typeof setTimeout> | null = null;
function setImmersive(on: boolean): void {
  ui.immersive = on;
  document.body.classList.toggle("immersive", on);
  if (on) { ui.drawer = ui.upnext = false; }
  render();
}
/** The debug mode: the rig's own readouts and dials over the show (rig/src/main.ts draws them clear of this page's
 *  chrome) and, on the top bar, what this page knows about the track in hand. The owner, 2026-11-12: "we should have
 *  a debug mode that turns on all the old data for troubleshooting". */
function setDebug(on: boolean): void { ui.debug = on; save(); render(); toast(on ? "Debug mode on (D turns it off)" : "Debug mode off"); }
/** The switch for the beam designs: the same song and seed written with them or without. The show is written again;
 *  the music plays on. */
function nextBeams(): void {
  ui.compare = (ui.compare + 1) % COMPARE.length;
  ui.ask = null;
  save(); syncShow(); render(); toast(COMPARE[ui.compare].says);
}
/** What a show that is up gives this page: the concert's page all of it, the drive's less the free camera, the game's no
 *  camera but its own. */
type ShowHandle = {
  camera(preset: string | null): void; shot(name?: string): void; bench?(ms: number): void;
  /** where the show is (rig/src/main.ts): the time, the bar and beat, the seed, the planner, the shot on screen */
  moment?(): Moment;
  /** its frames over the last second, null at rest (the drive: the concert's are on its own readout) */
  pace?(): { fps: number; worstMs: number } | null;
  /** a small JPEG of the next frame drawn, as a data URL */
  capture?(width?: number): Promise<string | null>;
  /** the cameras to choose from (the house's, the players' on this stage) and the one held; the free camera */
  cameras?(): { house: string[]; band: string[]; held: string | null };
  free?(pose?: FreePose | null): void;
  freePose?(): FreePose | null;
  freeKey?(code: string, down: boolean): boolean;
  freeRelease?(): void;
  /** the game, where the show is it */
  game?: GameHandle;
};
/** The show's own handle, where the frame holds a show that is up. */
function rigOf(): ShowHandle | null {
  try { const w = frame.contentWindow as unknown as { __rig?: ShowHandle; __show?: ShowHandle } | null; return w?.__rig ?? w?.__show ?? null; } catch { return null; }
}

// ---------------------------------------------------------------- notes while watching

// The owner, 2026-12-04: "Start with notes" (the plan of 2026-11-28: G while a show plays, a thumbs up or down and a
// line, "screenshot every time, discarded if i cancel the feedback"). The note keeps the moment (server/notes.ts), and
// the Notes tab plays it again: the same track, seed and switches, from a few seconds before.

/** A note being written: what it will keep, and the screenshot taken as the box opened. */
let draft: { note: Record<string, unknown>; image: Promise<string | null>; box: HTMLElement; input: HTMLInputElement; verdict: "up" | "down" | null } | null = null;
const openNotes = () => (S.notes ?? []).filter((n) => !n.done).length;

/** The show up in the frame, and where it is: null where none is up. */
function momentNow(): { t: Track; m: NonNullable<ReturnType<NonNullable<ShowHandle["moment"]>>>; rig: ShowHandle } | null {
  const t = current(), rig = rigOf();
  if (!t || !show || show.id !== t.id || show.state !== "ready" || !rig?.moment) return null;
  return { t, m: rig.moment(), rig };
}

function openNote(): void {
  if (draft) { draft.input.focus(); return; }
  const now = momentNow();
  if (!now) { toast("A note needs a show playing"); return; }
  const { t, m, rig } = now;
  const image = rig.capture ? rig.capture(640).catch(() => null) : Promise.resolve(null);
  const note = { track: t.id, t: m.t, bar: m.bar, beat: m.beat, seed: m.seed, planner: m.planner, shot: m.shot, switches: switchesOf(show?.ask ?? "", PLANNER_SWITCHES), view: viewNow(), level: gameUp()?.now().dials.level };
  const input = h("input", { class: "field grow", placeholder: "What do you see? (Enter saves, Esc drops it)", maxlength: 2000 });
  const pick = (v: "up" | "down") => { if (!draft) return; draft.verdict = draft.verdict === v ? null : v; upB.classList.toggle("on", draft.verdict === "up"); downB.classList.toggle("on", draft.verdict === "down"); input.focus(); };
  const upB = h("button", { class: "btn small up", title: "Thumbs up: this works", onclick: () => pick("up") }, icon("thumbup"));
  const downB = h("button", { class: "btn small down", title: "Thumbs down: this is wrong", onclick: () => pick("down") }, icon("thumbdown"));
  input.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") { e.preventDefault(); void saveNote(); }
    else if (e.key === "Escape") { e.preventDefault(); dropNote(); }
  });
  const box = h("div", { id: "notebox", role: "dialog", "aria-label": "A note on this moment" },
    h("div", { class: "head" }, icon("pen"), h("span", { class: "grow ell", text: `${full(t)} at ${mmss(m.t)}` }), ib("close", "Drop the note (Esc)", () => dropNote())),
    h("div", { class: "line" }, upB, downB, input),
    h("div", { class: "foot" }, h("span", { class: "grow ell", text: `${m.shot.held ? "held on" : "on"} ${m.shot.preset === "game" ? "the game's camera" : m.shot.preset ? camLabel(m.shot.preset) : "the show's camera"} · a screenshot is kept` }), h("button", { class: "btn small primary", text: "Save", onclick: () => void saveNote() })),
  );
  draft = { note, image, box, input, verdict: null };
  document.body.append(box);
  input.focus();
}
async function saveNote(): Promise<void> {
  if (!draft) return;
  const d = draft; draft = null; d.box.remove();
  const image = await d.image;
  const s = await act("note", { ...d.note, verdict: d.verdict, text: d.input.value, image });
  if (s) toast(image ? "Note saved, with its screenshot (Notes in the library)" : "Note saved (the show gave no screenshot)");
}
/** The note goes, and its screenshot with it: nothing was sent. */
function dropNote(): void { if (!draft) return; draft.box.remove(); draft = null; }

/** A moment played again: the track with its seed and switches, from a few seconds before (or held there, paused). */
function playMoment(l: { track: string; seed: string; t: number; switches: string[]; cam: string | null; view: View; level?: Level }, play: boolean): boolean {
  const tr = byId.get(l.track);
  if (!tr) { toast("That track is not in the library any more", true); return false; }
  if (l.seed) ui.seeds[tr.id] = l.seed; else delete ui.seeds[tr.id];
  ui.ask = { id: tr.id, ask: askOf(l.switches) };
  const at = Math.max(0, l.t - (play ? 3 : 0));
  ui.hold = l.cam || l.level ? { id: tr.id, cam: l.cam, level: l.level } : null;
  ui.part = l.view === "game" ? { id: tr.id, t: at } : null;
  if (ui.view !== "game") ui.watched = ui.view;
  ui.view = l.view;
  queue.set([tr.id], 0); errors = 0;
  load(tr.id, { play, at, moment: true });
  // (a show of it that is up already is not brought up again)
  if (show?.id === tr.id && show.state === "ready" && show.view === ui.view) { settle(); render(); }
  return true;
}
const noteMoment = (n: Note) => ({ track: n.track, seed: n.seed != null ? String(n.seed) : "", t: n.t, switches: n.switches, cam: n.shot?.held && n.shot.preset !== "free" ? n.shot.preset : null, view: n.view ?? ("concert" as View), level: n.level });

async function copyText(text: string, says: string): Promise<void> {
  try { await navigator.clipboard.writeText(text); toast(says); } catch { window.prompt("Copy the link:", text); }
}
function copyMomentLink(): void {
  const now = momentNow();
  if (!now) { toast("A link needs a show playing"); return; }
  const { t, m } = now;
  void copyText(linkOf(location.origin, { slug: t.slug, seed: m.seed != null ? String(m.seed) : "", t: m.t, switches: switchesOf(show?.ask ?? "", PLANNER_SWITCHES), cam: m.shot.held && m.shot.preset !== "free" ? m.shot.preset : null, view: viewNow(), level: gameUp()?.now().dials.level }), `A link to ${t.title} at ${mmss(m.t)} is copied`);
}

/** A link in this page's address (`/?show=...`): taken once the library is in, then gone from the address. */
let pendingLink = readLink(location.search, PLANNER_SWITCHES);
/** A link has been taken, and its moment is what is loaded: not the place the last session stopped at. */
let linked = false;
function takeLink(): void {
  if (!pendingLink || !loaded) return;
  const l = pendingLink; pendingLink = null;
  history.replaceState(null, "", location.pathname);
  const tr = S.tracks.find((x) => x.slug === l.slug);
  if (!tr) { toast(`No track "${l.slug}" in the library`, true); return; }
  if (playMoment({ track: tr.id, seed: l.seed, t: l.t, switches: l.switches, cam: l.cam, view: l.view, level: l.level }, false)) { linked = true; toast(`${full(tr)} at ${mmss(l.t)}: press play`); }
}

// ---------------------------------------------------------------- the camera menu

// The owner, 2026-11-28: "the free camera ... should be built along with the camera menu, so that the user can select
// a camera to watch or go to free mode"; a camera chosen is a jump cut, a house camera held stands still, the free
// camera looks round while a button is held (src/free-camera.ts). Built 2026-12-04: "lets do it".

const HOUSE_NAMES: Record<string, string> = {
  wide: "Wide", mid: "Mid", low: "Low", crowd: "In the crowd", aerial: "Aerial", side: "The side balcony",
  "corner-left": "The balcony's corner, left", "corner-right": "The balcony's corner, right", "band-left": "The band from the left",
  "band-right": "The band from the right", pit: "The pit", reverse: "Reverse: over the band to the crowd", "wing-left": "The stage's wing, left", "wing-right": "The stage's wing, right",
};
const PLAYER_NAMES: Record<string, string> = { vocals: "The singer", guitar: "The guitarist", bass: "The bassist", drums: "The drummer", keys: "The keyboard player", piano: "The pianist", synth: "The synth player", dj: "The DJ" };
const camLabel = (c: string | null) => (c !== null && viewNow() === "drive" ? (DRIVE_CAMERAS[c] ?? c).toLowerCase() : c === null ? "the show's own" : c === "free" ? "free" : c.startsWith("close-") ? (PLAYER_NAMES[c.slice(6)] ?? c).toLowerCase() + ", close" : (HOUSE_NAMES[c] ?? c).toLowerCase());
const isPose = (v: unknown): v is FreePose => {
  const p = v as FreePose | null;
  return !!p && Array.isArray(p.pos) && p.pos.length === 3 && p.pos.every((x) => Number.isFinite(x)) && [p.yaw, p.pitch, p.fov].every((x) => typeof x === "number" && Number.isFinite(x));
};
/** The free camera's place as the show has it now (kept, so the next song flies on from there). */
function freeNow(): FreePose | null {
  if (cam() === "free") { const p = rigOf()?.freePose?.(); if (p && isPose(p)) ui.free = p; }
  return ui.free;
}

/** The chosen camera on the show that is up: a house camera or a player's held, the free camera flown from where it
 *  was, the director's; one this song has not (a player who is not on its stage) gives the director's. */
function applyCam(): void {
  const rig = rigOf();
  if (!rig || !show || show.state !== "ready") return;
  const on = cam();
  if (on === "free") { rig.free?.(ui.free); return; }
  if (on) {
    const c = rig.cameras?.();
    const has = !!c && (c.house.includes(on) || (on.startsWith("close-") && c.band.includes(on.slice(6))));
    if (has) { rig.camera(on); return; }
    toast(`No ${camLabel(on)} in this song: the show's own camera`);
    ui.cams[viewNow()] = null; save(); render();
  }
  rig.camera(null);
}
function setCam(c: string | null): void {
  freeNow();
  // (picked from the menu, the free camera starts from the shot on screen; a song after flies on from where it was)
  if (c === "free" && cam() !== "free") ui.free = null;
  ui.cams[viewNow()] = c;
  save(); applyCam(); render();
  toast(c === "free" ? "Free camera: hold a mouse button and drag to look, W A S D to move, E and Q up and down, Shift faster, the wheel zooms; Esc (or C) gives the camera back" : c ? `Camera: ${camLabel(c)} (Esc gives the camera back to the show)` : "The show's own camera");
}
function cameraMenu(at: HTMLElement | { x: number; y: number }): void {
  const rig = rigOf(), c = show?.state === "ready" ? rig?.cameras?.() : null;
  if (!c) { toast("The camera menu needs a show up"); return; }
  const pick = (name: string | null, label: string): MenuItem => ({ label, icon: cam() === name ? "check" : undefined, run: () => setCam(name) });
  if (viewNow() === "drive") return menu(at, [pick(null, "The drive's own camera (the director)"), { heading: "On the road" }, ...c.house.map((h) => pick(h, DRIVE_CAMERAS[h] ?? h))]);
  menu(at, [
    pick(null, "The show's own camera (the director)"),
    pick("free", "Free camera"),
    { heading: "The house" },
    ...c.house.map((h) => pick(h, HOUSE_NAMES[h] ?? h)),
    ...(c.band.length ? [{ heading: "On the stage, close" } as MenuItem, ...c.band.map((r) => pick(`close-${r}`, PLAYER_NAMES[r] ?? r))] : []),
  ]);
}

const when = (iso: string) => { const d = new Date(iso); return Number.isNaN(+d) ? "" : d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); };
let notesSig = "";
function fillNotes(): void {
  const ns = S.notes ?? [];
  const sig = JSON.stringify([ns.map((n) => [n.id, n.done, n.text, n.verdict]), S.tracks.length]);
  if (sig === notesSig && $("list").childElementCount) return;
  notesSig = sig;
  if (!ns.length) return void fill($("list"), h("div", { class: "empty" }, h("b", { text: "No notes yet" }), "Press G while a show plays to note a moment: a thumbs up or down, a line, and a screenshot. Each one plays its moment again from here."));
  fill($("list"), ...ns.map((n) => {
    const t = byId.get(n.track);
    return h("div", { class: `row note${n.done ? " done" : ""}`, style: "cursor:pointer", title: "Play this moment again: the same seed and switches, from a few seconds before", onclick: () => { playMoment(noteMoment(n), true); } },
      n.image ? h("img", { class: "shot", src: `/api/player/note-image/${n.id}`, loading: "lazy", alt: "" }) : h("div", { class: "shot" }),
      h("div", { class: "grow" },
        h("div", { class: `t ell${n.verdict ? ` ${n.verdict}` : ""}` }, n.verdict ? icon(n.verdict === "up" ? "thumbup" : "thumbdown") : null, n.text || "(no words)"),
        h("div", { class: "s ell", text: `${t ? full(t) : n.title} · ${mmss(n.t)}${n.view === "drive" ? " · night drive" : n.view === "game" ? ` · game${n.level ? `, ${n.level}` : ""}` : ""}${n.shot?.preset ? ` · ${n.shot.preset}` : ""} · ${when(n.at)}` })),
      h("div", { class: "acts" },
        ib("link", "Copy a link to this moment", () => void copyText(linkOf(location.origin, { slug: n.slug, ...noteMoment(n) }), "The link is copied")),
        ib("check", n.done ? "Mark it open again" : "Mark it done", () => void act("notes", { action: n.done ? "undone" : "done", id: n.id }), { class: n.done ? "on" : "" }),
        ib("trash", "Delete the note and its screenshot", () => void act("notes", { action: "remove", id: n.id }))));
  }));
}
/** With the debug mode on, the rig's own keys work from this page too (the frame has them when the stage has the
 *  focus): 1 to 4 the camera presets and 0 the show's own camera, S a screenshot, B the bench. */
function rigKey(k: string): boolean {
  const rig = rigOf();
  if (!rig || show?.state !== "ready" || show.view !== "concert") return false;
  const cam: Record<string, string | null> = { "1": "wide", "2": "mid", "3": "low", "4": "crowd", "0": null };
  if (k in cam) rig.camera(cam[k]); else if (k === "s") rig.shot(); else if (k === "b") rig.bench?.(5000); else return false;
  return true;
}
window.addEventListener("mousemove", () => {
  if (!ui.immersive && !driving) return;
  document.body.classList.add("awake");
  if (wake) clearTimeout(wake);
  wake = setTimeout(() => { document.body.classList.remove("awake"); renderDriving(); }, 2600);
  renderDriving();
});
// (over the show the mouse is that page's, and this one hears nothing of it: so it is asked. A nudge of the desk is no move,
// nor is a drag: the free camera's look round)
for (const el of [frame, spare]) el.addEventListener("load", () => pageOf(el)?.addEventListener("pointermove", (e) => { if (asleep() && !e.buttons && Math.hypot(e.movementX, e.movementY) > 2) window.dispatchEvent(new Event("mousemove")); }, { passive: true }));

// ---------------------------------------------------------------- what is shown

const full = (t: Track) => (t.artist ? `${t.artist} - ${t.title}` : t.title);
const sub = (t: Track) => [t.artist, t.album].filter(Boolean).join(" · ");
const item = (id: string): ItemView | undefined => S.queue.items.find((x) => x.id === id);

/** The library as the list shows it: searched and sorted. */
function shown(): Track[] {
  const q = ui.search.trim().toLowerCase();
  let ts = S.tracks;
  if (q) { const words = q.split(/\s+/); ts = ts.filter((t) => { const hay = `${t.title} ${t.artist} ${t.album}`.toLowerCase(); return words.every((w) => hay.includes(w)); }); }
  if (ui.sort === "title") ts = [...ts].sort((a, b) => a.title.localeCompare(b.title));
  else if (ui.sort === "artist") ts = [...ts].sort((a, b) => (a.artist || "~").localeCompare(b.artist || "~") || a.album.localeCompare(b.album) || a.title.localeCompare(b.title));
  else ts = [...ts].sort((a, b) => (b.addedAt || "").localeCompare(a.addedAt || ""));
  return ts;
}

/** tracks found to have no album art (asked for once, not at every drawing of a list) */
const noCover = new Set<string>();
function cover(t: Track, cls = "art"): HTMLElement {
  const blank = () => h("div", { class: `${cls} noart` }, cls === "art" ? null : icon("note"));
  if (noCover.has(t.id)) return blank();
  const img = h("img", { class: cls, alt: "", loading: "lazy", src: `/api/player/cover/${t.id}` });
  img.addEventListener("error", () => { noCover.add(t.id); img.replaceWith(blank()); }, { once: true });
  return img;
}

function chip(t: Track): HTMLElement | null {
  if (t.status === "ready") return null;
  const it = item(t.id);
  if (t.status === "analysing") return h("span", { class: "chip analysing", "data-prog": t.id, text: `${Math.round((it?.progress ?? 0) * 100)}%`, title: doing(it) });
  if (t.status === "queued") { const n = S.queue.items.filter((x) => x.state === "queued" || x.state === "paused").findIndex((x) => x.id === t.id); return h("span", { class: "chip", text: n >= 0 ? `queued ${n + 1}` : "queued", title: "Waiting for its analysis" }); }
  if (t.status === "paused") return h("span", { class: "chip paused", text: "paused", title: "Its analysis is paused" });
  if (t.status === "failed") return h("span", { class: "chip failed", text: "failed", title: t.error ?? "The analysis did not finish" });
  return h("span", { class: "chip", text: "no show", title: "Not analysed: it plays as plain audio" });
}

const points = (n: number): string => Math.round(n).toLocaleString("en-US");
/** The level the game is on: the game's word where it is up, else the one last chosen. */
const levelNow = (): Level => gameUp()?.now().dials.level ?? levelKept();
/** The best runs of a song, while the songs are shown as the game: on the level it is on, and in its title on every one. */
function bestChip(t: Track): HTMLElement | null {
  if (ui.view !== "game") return null;
  const on = levelNow(), best = S.scores[`${t.slug}/${on}`];
  if (!best) return null;
  const all = LEVELS.flatMap((l) => { const b = S.scores[`${t.slug}/${l}`]; return b ? [`${levelName(l)}${b.stars ? ` ${b.stars.toFixed(1)}` : ""}: ${points(b.score)}, ${Math.floor(b.timing * 100 + 1e-9)} % timing, ${b.crashes} ${b.crashes === 1 ? "crash" : "crashes"}`] : []; });
  return h("span", { class: "chip best tnum", text: points(best.score), title: `Your best runs\n${all.join("\n")}` });
}

/** The menu of things to do with a track. */
function trackMenu(at: HTMLElement, t: Track, more: MenuItem[] = []): void {
  const items: MenuItem[] = [
    { label: "Play next", icon: "top", run: () => { queue.playNext([t.id]); if (!cur) load(queue.current, { play: true }); else { render(); save(); } toast(`${t.title} plays next`); } },
    { label: "Add to the queue", icon: "queue", run: () => { queue.append([t.id]); if (!cur) load(queue.current, { play: true }); else { render(); save(); } toast(`${t.title} added to the queue`); } },
    { sep: true }, { heading: "Add to a playlist" },
    ...S.playlists.map((p): MenuItem => ({ label: p.name, icon: "list", run: () => { void act("playlist", { action: "add", id: p.id, tracks: [t.id] }).then((s) => { if (s) toast(`Added to ${p.name}`); }); } })),
    { label: "Create a playlist with it", icon: "plus", run: () => { void act("playlist", { action: "create", name: "New playlist", tracks: [t.id] }).then((s) => { const made = (s as (PlayerState & { created?: Playlist }) | null)?.created; if (made) { ui.tab = "playlists"; ui.playlist = made.id; ui.renaming = true; ui.drawer = true; render(); } }); } },
    ...more,
  ];
  if (!t.builtin) {
    items.push({ sep: true });
    if (t.status === "idle") items.push({ label: "Analyse it", icon: "retry", run: () => void act("queue", { action: "analyse", id: t.id }) });
    if (t.status === "failed") items.push({ label: "Try the analysis again", icon: "retry", run: () => void act("queue", { action: "retry", id: t.id }) });
    if (t.status === "queued" || t.status === "paused" || t.status === "analysing") items.push({ label: "Take off the import queue", icon: "close", run: () => void act("queue", { action: "remove", id: t.id }) });
    items.push({ label: "Remove from the library", icon: "trash", danger: true, run: () => { void act("track", { action: "remove", id: t.id }).then((s) => { if (s) toast(`${t.title} removed (its file and its analysis are kept)`); }); } });
  }
  const row = at.closest(".row");
  row?.classList.add("menu");
  menu(at, items, () => row?.classList.remove("menu"));
}

function trackRow(t: Track, o: { n?: number; onplay: () => void; extra?: HTMLElement[]; menuMore?: MenuItem[]; attrs?: Record<string, unknown> }): HTMLElement {
  const row = h("div", { class: `row${cur?.id === t.id ? " now" : ""}`, title: full(t), ondblclick: o.onplay, ...(o.attrs ?? {}) },
    o.n !== undefined ? h("span", { class: "n tnum", text: o.n }) : null,
    cover(t),
    h("div", { class: "grow" }, h("div", { class: "t ell", text: t.title }), h("div", { class: "s ell", text: sub(t) || (t.builtin ? "eval set" : " ") })),
    chip(t),
    bestChip(t),
    h("span", { class: "len dim tnum", text: t.durationS ? clock(t.durationS) : "" }),
    h("div", { class: "acts" }, ib("play", "Play", o.onplay), ...(o.extra ?? []), ib("more", "More", (e) => trackMenu(e.currentTarget as HTMLElement, t, o.menuMore))),
  );
  return row;
}

// ---------------------------------------------------------------- render

let queued = false;
/** (a page that is not in front gets no animation frames, and does not always say it is hidden: a timer stands
 *  behind the frame, so the page is right when it is looked at again) */
const soon = (f: () => void) => { let ran = false; const run = () => { if (!ran) { ran = true; f(); } }; requestAnimationFrame(run); setTimeout(run, 150); };
function render(): void { if (queued) return; queued = true; soon(() => { queued = false; renderTop(); renderDrawer(); renderUpNext(); renderBar(); renderCard(); renderSettings(); live(); }); }

const setText = (id: string, text: string) => { const el = document.getElementById(id); if (el && el.textContent !== text) el.textContent = text; };
const setWidth = (id: string, x: number) => { const el = document.getElementById(id); if (el) el.style.width = `${(Math.max(0, Math.min(1, x)) * 100).toFixed(1)}%`; };
/** The numbers that move while the import runs, set where they stand: nothing is rebuilt for them. */
function live(): void {
  const q = S.queue, running = q.items.find((x) => x.state === "running");
  const waiting = q.items.filter((x) => x.state === "queued" || x.state === "paused"), failed = q.items.filter((x) => x.state === "failed").length;
  const left = waiting.length + (running ? 1 : 0);
  setText("pilltext", running ? `${q.pausing ? "Pausing" : "Importing"} ${running.title} · ${Math.round(running.progress * 100)}%${left > 1 ? ` · ${left - 1} waiting` : ""}`
    : left ? `Import paused · ${left} waiting` : `${failed} import${failed === 1 ? "" : "s"} failed`);
  for (const el of document.querySelectorAll<HTMLElement>("[data-prog]")) { const it = item(el.dataset.prog ?? ""); if (it) { const txt = `${Math.round(it.progress * 100)}%`; if (el.textContent !== txt) el.textContent = txt; el.title = stageName(it.stage); } }
  if (running) {
    setText("imp-pct", `${Math.round(running.progress * 100)}%`);
    setText("imp-sub", `${running.artist ? `${running.artist} · ` : ""}${doing(running)}${waitText(running) ? ` · ${waitText(running)}` : ""}`);
    setWidth("imp-bar", running.progress);
  }
  setText("imp-left", left ? `${left} track${left === 1 ? "" : "s"} to go · ${roughly(q.etaS)} of analysis left` : "");
  const t = current(), it = t ? item(t.id) : undefined;
  if (t && it && t.status === "analysing") {
    setText("card-what", `Preparing its show: ${doing(it).toLowerCase()}${waitText(it) ? `, ${waitText(it)}` : ""}. It plays as plain audio until then.`);
    setWidth("card-bar", it.progress);
  }
}

let topSig = "";
function renderTop(): void {
  const q = S.queue, liveItems = q.items.filter((x) => x.state !== "failed");
  const running = q.items.find((x) => x.state === "running");
  const kind = !q.items.length ? "" : running ? (q.pausing ? "paused" : "run") : liveItems.length ? "paused" : "failed";
  const t = current(), seed = t ? seedOf(t.id) : "", has = ui.debug && t?.status === "ready", on = viewNow(), road = on !== "concert";
  const up = !!t && show?.id === t.id && show.state === "ready";
  const sig = JSON.stringify([ui.drawer, kind, ui.debug, ui.debug && [t?.slug, t?.status, seed, ui.compare], up, cam(), viewNow()]);
  renderViews();
  if (sig === topSig) return void renderDebug();
  topSig = sig;
  const ask = t ? `track=${encodeURIComponent(t.slug)}${/^\d+$/.test(seed) ? `&seed=${seed}` : ""}${askFor(t.id)}` : "";
  const link = (label: string, href: string, title: string) => h("a", { class: "dbglink", href, target: "_blank", rel: "noopener", title, text: label });
  fill($("top"),
    ib("menu", "Library (L)", () => { ui.drawer = !ui.drawer; render(); }, { class: ui.drawer ? "on" : "" }),
    h("span", { class: "brand", text: "Refract" }),
    ui.debug ? h("span", { id: "dbg", class: "grow ell tnum" }) : h("span", { class: "grow" }),
    has && road ? link(on === "game" ? "game page" : "drive page", `/drive.html?track=${encodeURIComponent(t!.slug)}${/^\d+$/.test(seed) ? `&seed=${seed}` : ""}${on === "game" ? "&game=1" : ""}`, "This drive on its own page, with every switch (a new tab)") : null,
    has && !road ? link("rig page", `/rig.html?scene=house&${ask}&gen=1&audio=1`, "This show on the rig's own page, with its loop, its seek and every dial (a new tab)") : null,
    has ? link("song map", `/maps/${t!.slug}.json`, "The song map the show is written from") : null,
    has && !road ? link("cue sheet", `/api/generate?${ask}`, "The show as the planner wrote it") : null,
    kind ? h("button", { id: "pill", class: kind, title: "The import queue", onclick: () => { ui.tab = "import"; ui.drawer = true; render(); } }, h("span", { class: "dot" }), h("span", { id: "pilltext", class: "ell" })) : null,
    up && on !== "game" ? ib("camera", `Camera (C): ${camLabel(cam())}`, (e) => cameraMenu(e.currentTarget as HTMLElement), { id: "cambtn", class: cam() ? "on" : "" }) : null,
    up ? ib("pen", "Note this moment (G): a thumbs up or down, a line and a screenshot", () => openNote()) : null,
    up ? ib("link", "Copy a link to this moment: the song, the seed, the switches and the time", () => copyMomentLink()) : null,
    ib("grid", "Tools and spikes: the dev server's other pages", (e) => pagesMenu(e.currentTarget as HTMLElement)),
    ib("dials", "Debug: the rig's readouts and dials (D)", () => setDebug(!ui.debug), { class: ui.debug ? "on" : "" }),
    ib("eye", "Hide the controls (H)", () => setImmersive(true)),
    ib("full", "Full screen (F)", () => fullscreen()),
  );
  renderDebug();
}
/** What the songs are shown as: the two views side by side, the one chosen under the mark, which slides. It is kept on
 *  the page and only set (rebuilt, the mark would jump); the one chosen has a line running under its name until its
 *  show is up. */
const viewKeys = VIEWS.map((v) => h("button", { class: "view", role: "radio", title: `${v.what} (${v.id === "game" ? "R" : "V"})`, onclick: (e: MouseEvent) => { (e.currentTarget as HTMLElement).blur(); setView(v.id); } }, icon(v.icon), h("span", { text: v.name })));
fill($("views"), h("i", { class: "mark" }), ...viewKeys);
function renderViews(): void {
  const busy = !!coming || show?.state === "loading";
  $("views").style.setProperty("--at", String(VIEWS.findIndex((v) => v.id === ui.view)));
  document.body.classList.toggle("debug", ui.debug);
  VIEWS.forEach((v, i) => {
    const on = v.id === ui.view;
    viewKeys[i].classList.toggle("on", on);
    viewKeys[i].classList.toggle("busy", on && busy);
    viewKeys[i].setAttribute("aria-checked", String(on));
  });
}
/** The dev server's other pages (pages.ts), each on the track in hand and its show's seed: the tools, the spikes, and
 *  the song map viewer on its own server (faint, with how to start it, while that one is not up: asked each time the
 *  menu opens, the line set right when the answer comes; drawn meanwhile as it last was). */
let viewerUp = true;
function pagesMenu(at: HTMLElement): void {
  const t = current(), here = t?.status === "ready" ? { track: t.slug, seed: seedOf(t.id) } : {};
  const items: MenuItem[] = [];
  for (const g of GROUPS) {
    const pages = PAGES.filter((p) => p.group === g.group && p.id !== "player");
    if (!pages.length) continue;
    items.push({ heading: g.heading }, ...pages.map((p) => ({ label: p.name, href: hrefOf(p, here), note: p.what })));
  }
  items.push({ heading: "Another server" }, { label: VIEWER.name, href: VIEWER.url, note: viewerUp ? VIEWER.what : VIEWER.down, blank: true, down: !viewerUp });
  menu(at, items);
  void reach(VIEWER.url).then((up) => {
    viewerUp = up;
    const a = document.querySelector<HTMLAnchorElement>(`#menu a[href="${VIEWER.url}"]`), note = a?.querySelector("small");
    if (a && note) { a.classList.toggle("down", !up); note.textContent = up ? VIEWER.what : VIEWER.down; }
  });
}
/** What this page knows about the track in hand, on the top bar while the debug mode is on. */
function renderDebug(): void {
  const el = document.getElementById("dbg");
  if (!el) return;
  const t = current();
  const up = show?.state === "ready" ? rigOf() : null, pace = up?.pace?.();
  const text = !t ? "nothing loaded" : [
    // (first, so a narrow window cuts something else off)
    up?.pace ? (pace ? `${pace.fps.toFixed(0)} fps, longest frame ${pace.worstMs.toFixed(0)} ms` : "not drawing") : "",
    t.slug, t.status,
    cur ? `${cur.clock} ${audio.currentTime.toFixed(2)} s${waiting ? " (held for the show)" : audio.paused ? " (paused)" : ""}` : "",
    show ? `show ${show.state}${show.tookMs !== undefined ? ` in ${(show.tookMs / 1000).toFixed(1)} s` : ""}${show.seedUsed != null ? `, seed ${show.seedUsed}` : ""}${COMPARE[show.compare]?.status ?? ""}` : "no show",
    show?.label ?? "",
  ].filter(Boolean).join("  ·  ");
  if (el.textContent !== text) el.textContent = text;
}

// (by itself too: the music's own word of its time does not come while it is paused, and the frames a second would stand
// at the last ones drawn)
setInterval(() => { if (ui.debug) renderDebug(); }, 500);

let paneKey = "", tabsSig = "";
function renderDrawer(): void {
  $("drawer").classList.toggle("open", ui.drawer);
  const fx = S.fetches ?? [];
  const liveN = S.queue.items.filter((x) => x.state !== "failed").length + fx.filter((f) => f.state === "fetching" || f.state === "adding").length;
  const impN = S.queue.items.length + fx.length;
  const tabsNow = JSON.stringify([ui.tab, S.tracks.length, S.playlists.length, impN, liveN, openNotes()]);
  if (tabsNow !== tabsSig) {
    tabsSig = tabsNow;
    const tab = (id: Tab, label: string, count?: HTMLElement | null) => h("button", { class: ui.tab === id ? "on" : "", onclick: () => { ui.tab = id; if (id !== "playlists") ui.playlist = null; save(); render(); } }, label, count);
    fill($("tabs"),
      tab("library", "Library", h("span", { class: "count", text: S.tracks.length })),
      tab("playlists", "Playlists", S.playlists.length ? h("span", { class: "count", text: S.playlists.length }) : null),
      tab("add", "Add music"),
      tab("import", "Importing", impN ? h("span", { class: `count${liveN ? " live" : ""}`, text: impN }) : null),
      tab("notes", "Notes", openNotes() ? h("span", { class: "count", text: openNotes() }) : null),
    );
  }
  // the pane's frame (its fields keep their focus) is built when the view changes; its lists every time
  const key = `${ui.tab}:${ui.tab === "playlists" ? ui.playlist ?? "" : ""}`;
  const pane = $("pane");
  if (key !== paneKey) { paneKey = key; libSig = plsSig = plSig = impSig = addSig = notesSig = ""; fill(pane, ...(ui.tab === "library" ? libraryFrame() : ui.tab === "playlists" ? (ui.playlist ? playlistFrame() : playlistsFrame()) : ui.tab === "add" ? addFrame() : [h("div", { id: "list", class: "list" })])); }
  if (ui.tab === "library") fillLibrary(); else if (ui.tab === "playlists") { if (ui.playlist) fillPlaylist(); else fillPlaylists(); } else if (ui.tab === "add") fillAdd(); else if (ui.tab === "notes") fillNotes(); else fillImport();
}

// -- the library

function libraryFrame(): HTMLElement[] {
  const search = h("input", { class: "field grow", type: "search", placeholder: "Search titles, artists, albums", value: ui.search, oninput: () => { ui.search = search.value; fillLibrary(); } });
  const sort = h("select", { class: "field", title: "Order", onchange: () => { ui.sort = sort.value as Sort; save(); fillLibrary(); } },
    h("option", { value: "added", text: "Recently added" }), h("option", { value: "title", text: "Title" }), h("option", { value: "artist", text: "Artist" }));
  sort.value = ui.sort;
  return [h("div", { class: "tools" }, search, sort), h("div", { id: "list", class: "list" })];
}
let libSig = "";
/** What the lists show of the game's best runs. */
const bestSig = () => (ui.view === "game" ? [levelNow(), S.scores] : 0);
function fillLibrary(): void {
  const ts = shown();
  const sig = JSON.stringify([ts.map((t) => [t.id, t.title, t.artist, t.album, t.status, t.error]), cur?.id, S.queue.items.map((x) => x.id), loaded, bestSig()]);
  if (sig === libSig && $("list").childElementCount) return;
  libSig = sig;
  const ids = ts.map((t) => t.id);
  if (!S.tracks.length) return void fill($("list"), h("div", { class: "empty" }, h("b", { text: loaded ? "The library is empty" : "Loading the library" }), loaded ? "Add some music to get started." : null, loaded ? h("div", { style: "margin-top:14px" }, h("button", { class: "btn primary", text: "Add music", onclick: () => { ui.tab = "add"; render(); } })) : null));
  if (!ts.length) return void fill($("list"), h("div", { class: "empty" }, h("b", { text: "Nothing matches" }), `No title, artist or album has "${ui.search.trim()}".`));
  fill($("list"), ...ts.map((t, i) => trackRow(t, { onplay: () => playFrom(ids, i) })));
}

// -- the playlists

function playlistsFrame(): HTMLElement[] {
  const name = h("input", { class: "field grow", placeholder: "New playlist name", onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter") make(); } });
  const make = () => { const n = name.value.trim(); void act("playlist", { action: "create", name: n || "New playlist" }).then(() => { name.value = ""; }); };
  return [h("div", { class: "tools" }, name, h("button", { class: "btn", onclick: make }, icon("plus"), "Create")), h("div", { id: "list", class: "list" })];
}
const plLength = (p: Playlist) => p.tracks.reduce((a, id) => a + (byId.get(id)?.durationS ?? 0), 0);
const plIds = (p: Playlist) => p.tracks.filter((id) => byId.has(id));
let plsSig = "", plSig = "", impSig = "", addSig = "";
function fillPlaylists(): void {
  const sig = JSON.stringify(S.playlists.map((p) => [p.id, p.name, p.tracks.length, Math.round(plLength(p))]));
  if (sig === plsSig && $("list").childElementCount) return;
  plsSig = sig;
  if (!S.playlists.length) return void fill($("list"), h("div", { class: "empty" }, h("b", { text: "No playlists yet" }), "Name one above, or use a track's menu to start one from a song."));
  fill($("list"), ...S.playlists.map((p) => h("div", { class: "row", onclick: () => { ui.playlist = p.id; render(); }, style: "cursor:pointer" },
    h("div", { class: "art noart", style: "display:flex;align-items:center;justify-content:center;color:#4a5262" }, icon("list")),
    h("div", { class: "grow" }, h("div", { class: "t ell", text: p.name }), h("div", { class: "s", text: `${p.tracks.length} track${p.tracks.length === 1 ? "" : "s"}${p.tracks.length ? ` · ${roughly(plLength(p)).replace("about ", "")}` : ""}` })),
    h("div", { class: "acts" }, ib("play", "Play", () => { const ids = plIds(p); if (ids.length) { queue.setShuffle(false); playFrom(ids, 0); } }), ib("shuffle", "Shuffle", () => { const ids = plIds(p); if (ids.length) { queue.shuffle = true; playFrom(ids, Math.floor(Math.random() * ids.length)); } })),
  )));
}
function playlistFrame(): HTMLElement[] { return [h("div", { id: "plhead" }), h("div", { id: "list", class: "list" })]; }
let dragFrom = -1;
function fillPlaylist(): void {
  const p = S.playlists.find((x) => x.id === ui.playlist);
  if (!p) return;
  const ids = plIds(p);
  const sig = JSON.stringify([p.id, p.name, p.tracks.map((id) => [id, byId.get(id)?.status, byId.get(id)?.title]), cur?.id, ui.renaming, ui.armed === p.id, bestSig()]);
  if (sig === plSig && $("list").childElementCount) return;
  plSig = sig;
  const title = ui.renaming
    ? h("input", { class: "field grow", value: p.name, onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { ui.renaming = false; render(); } }, onblur: (e: FocusEvent) => { const n = (e.target as HTMLInputElement).value.trim(); ui.renaming = false; if (n && n !== p.name) void act("playlist", { action: "rename", id: p.id, name: n }); else render(); } })
    : h("h3", { class: "grow ell", text: p.name, title: "Rename", style: "cursor:text", onclick: () => { ui.renaming = true; render(); } });
  const head = $("plhead");
  if (!(ui.renaming && head.querySelector("input"))) {
    fill(head, 
      h("div", { class: "head" }, ib("back", "All playlists", () => { ui.playlist = null; ui.renaming = false; ui.armed = null; render(); }), title, ib("pen", "Rename", () => { ui.renaming = true; render(); })),
      h("div", { class: "tools" },
        h("button", { class: "btn primary", disabled: !ids.length, onclick: () => { queue.setShuffle(false); playFrom(ids, 0); } }, icon("play"), "Play"),
        h("button", { class: "btn", disabled: !ids.length, onclick: () => { queue.shuffle = true; playFrom(ids, Math.floor(Math.random() * ids.length)); } }, icon("shuffle"), "Shuffle"),
        h("span", { class: "grow dim", text: p.tracks.length ? `${p.tracks.length} track${p.tracks.length === 1 ? "" : "s"} · ${roughly(plLength(p)).replace("about ", "")}` : "" }),
        // deleting a list takes two presses
        h("button", { class: "btn danger", text: ui.armed === p.id ? "Really delete?" : "Delete", onclick: () => { if (ui.armed === p.id) { ui.armed = null; void act("playlist", { action: "remove", id: p.id }); } else { ui.armed = p.id; render(); setTimeout(() => { if (ui.armed === p.id) { ui.armed = null; render(); } }, 4000); } } }),
      ),
    );
    if (ui.renaming) { const f = head.querySelector("input"); f?.focus(); f?.select(); }
  }
  if (!p.tracks.length) return void fill($("list"), h("div", { class: "empty" }, h("b", { text: "This playlist is empty" }), "Open a track's menu in the library and choose this playlist."));
  fill($("list"), ...p.tracks.map((id, i) => {
    const t = byId.get(id);
    if (!t) return h("div", { class: "row faint" }, h("span", { class: "n", text: i + 1 }), "a track no longer in the library");
    return trackRow(t, {
      n: i + 1, onplay: () => { queue.setShuffle(false); playFrom(ids, ids.indexOf(id) < 0 ? 0 : p.tracks.slice(0, i + 1).filter((x) => byId.has(x)).length - 1); },
      extra: [ib("close", "Take off this playlist", () => void act("playlist", { action: "removeAt", id: p.id, index: i }))],
      attrs: {
        draggable: true,
        ondragstart: (e: DragEvent) => { dragFrom = i; (e.currentTarget as HTMLElement).classList.add("drag"); e.dataTransfer?.setData("text/plain", String(i)); },
        ondragend: (e: DragEvent) => { dragFrom = -1; (e.currentTarget as HTMLElement).classList.remove("drag"); document.querySelectorAll(".row.over").forEach((x) => x.classList.remove("over")); },
        ondragover: (e: DragEvent) => { if (dragFrom >= 0) { e.preventDefault(); (e.currentTarget as HTMLElement).classList.add("over"); } },
        ondragleave: (e: DragEvent) => (e.currentTarget as HTMLElement).classList.remove("over"),
        ondrop: (e: DragEvent) => { e.preventDefault(); e.stopPropagation(); if (dragFrom >= 0 && dragFrom !== i) void act("playlist", { action: "move", id: p.id, from: dragFrom, to: dragFrom < i ? i - 1 : i }); dragFrom = -1; },
      },
    });
  }));
}

// -- adding music: one view of a folder, its folders and the audio files in it together, each with a tick (the owner,
// 2026-11-12: "the browse/find music thing is kind of weird ... seems like those could be integrated together")

type Under = { files: Found[]; truncated: boolean };
/** the folders walked this session: every audio file under each (what a folder's tick takes) */
const under = new Map<string, Under>();
/** where each folder's list was left, and where the list goes when the folder in hand is drawn */
const tops = new Map<string, number>();
let place: { top?: number; row?: string } | null = null;
let addV = 0, opening: "no" | "yes" | "failed" = "no";

const inLib = (): Set<string> => new Set(S.tracks.map((t) => norm(t.source)).filter(Boolean));
const fileName = (p: string) => p.split(/[\\/]/).pop() || p;
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

function addFrame(): HTMLElement[] {
  const path = h("input", { id: "path", class: "field grow", placeholder: "A folder, e.g. D:\\Music\\Artist", value: ui.path, spellcheck: false, title: "Type or paste a folder (or a file) and press Enter",
    onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter") void goTo(path.value); } });
  // a video's link (server/fetch.ts: the owner, 2026-12-04, "get the audio from a youtube video and make a concert out of it")
  const link = h("input", { id: "link", class: "field grow", type: "url", placeholder: "A video's link: its audio is fetched and imported", spellcheck: false,
    title: "Paste a video's address and press Enter: yt-dlp fetches its audio and it goes on the import queue. For music you have the right to use; the site's own terms apply.",
    onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter") void fetchLink(link); } });
  return [
    h("div", { id: "links", class: `tools${S.links ? "" : " hidden"}` }, link, h("button", { class: "btn", title: "Fetch the video's audio and import it", onclick: () => void fetchLink(link) }, icon("link"), "Fetch")),
    h("div", { class: "tools" }, path, h("button", { class: "btn", onclick: () => void goTo(path.value) }, icon("folder"), "Open")),
    h("div", { id: "where" }),
    h("div", { id: "list", class: "list" }),
    h("div", { id: "addbar" }),
  ];
}

/** A video's audio by its link (server/fetch.ts): fetched, named from the video, and put on the import queue. */
async function fetchLink(field: HTMLInputElement): Promise<void> {
  const url = field.value.trim();
  if (!url) return;
  const r = await act("fetch", { url });
  if (!r) return;
  field.value = "";
  toast("Fetching the audio: it goes on the import queue when it is here");
  ui.tab = "import"; render();
}

/** Every audio file under a folder, where this session has walked it (or, in full, a folder above it). */
function underOf(dir: string): Under | null {
  const k = norm(dir), hit = under.get(k);
  if (hit) return hit;
  for (const [root, u] of under) {
    if (u.truncated || !k.startsWith(root + "\\")) continue;
    const part = { files: u.files.filter((x) => norm(x.path).startsWith(k + "\\")), truncated: false };
    under.set(k, part);
    return part;
  }
  return null;
}

/** Open a folder. Going up, the list comes back where it was left, with the folder just left marked in it (the owner,
 *  2026-11-12: "when going back up a folder step, try and keep the same spot in the list instead of snapping back to
 *  the top"). */
async function goTo(p: string): Promise<boolean> {
  const from = ui.folder && !ui.folder.error ? ui.folder.path : null;
  const list = document.getElementById("where") ? document.getElementById("list") : null;
  if (from !== null && list) tops.set(norm(from), list.scrollTop);
  let f: Folder;
  try { f = await api<Folder>("browse", { path: p }); } catch (e) { toast((e as Error).message, true); return false; }
  ui.folder = { ...f, files: f.files ?? [] };
  const back = from !== null ? stepBack(f.path, from) : null;
  place = f.focus ? { row: f.focus } : back !== null ? { top: tops.get(norm(f.path)), row: back } : { top: 0 };
  // a file's own path: its folder, with the file ticked
  if (f.focus && !inLib().has(norm(f.focus))) ui.picked.add(f.focus);
  if (!f.error) { ui.path = f.path; save(); const field = document.getElementById("path") as HTMLInputElement | null; if (field) field.value = f.path; }
  addV++;
  render();
  return true;
}

/** Tick or clear everything under a folder (the server walks its folders, once a session). */
async function pickDir(dir: string, name: string, on: boolean): Promise<void> {
  if (!on) {
    const k = norm(dir) + "\\";
    for (const p of [...ui.picked]) if (norm(p).startsWith(k)) ui.picked.delete(p);
    return void tickAdd();
  }
  let u = underOf(dir);
  if (!u) {
    ui.walking = dir; tickAdd();
    try {
      const r = await api<{ files: Found[]; truncated: boolean; error?: string }>("scan", { path: dir });
      u = { files: r.files, truncated: r.truncated };
      under.set(norm(dir), u);
      if (r.truncated) toast(`${name} holds more than is listed in one go: the first ${r.files.length} files are ticked. Open it and take a folder at a time for the rest.`, true);
    } catch (e) { toast((e as Error).message, true); }
    ui.walking = null;
  }
  if (u) {
    const lib = inLib(), fresh = u.files.filter((x) => !lib.has(norm(x.path)));
    if (!u.files.length) toast(`No music in ${name}`);
    else if (!fresh.length) toast(`Everything in ${name} is in the library already`);
    for (const x of fresh) ui.picked.add(x.path);
  }
  tickAdd();
}

async function addPicked(): Promise<void> {
  const paths = [...ui.picked];
  if (!paths.length || ui.busy) return;
  ui.busy = true; tickAdd();
  try {
    const r = await api<{ added: Track[]; already: Track[]; rejected: string[] }>("add", { paths });
    toast(`${plural(r.added.length, "track")} added${r.already.length ? `, ${r.already.length} already in the library` : ""}${r.rejected.length ? `, ${r.rejected.length} could not be read` : ""}`);
    ui.picked.clear(); addV++; ui.tab = "import";
    apply(await api<PlayerState>("state"));
  } catch (e) { toast((e as Error).message, true); }
  ui.busy = false; tickAdd(); render();
}

function fillAdd(): void {
  const list = $("list"), where = $("where"), f = ui.folder;
  if (!f) {
    // the first time the tab is shown: the folder last open, or the drives
    if (opening === "no") { opening = "yes"; void goTo(ui.path).then((ok) => { opening = ok ? "no" : "failed"; if (!ok) render(); }); }
    const none = `none:${opening}`;
    if (none !== addSig) {
      addSig = none;
      fill(where); fill($("addbar"));
      fill(list, h("div", { class: "empty" }, h("b", { text: opening === "failed" ? "The folders could not be listed" : "Opening" }),
        opening === "failed" ? h("div", { style: "margin-top:12px" }, h("button", { class: "btn", text: "Try again", onclick: () => { opening = "no"; render(); } })) : null));
    }
    return;
  }
  // (a link can be fetched where yt-dlp is installed: the box is not there without it)
  document.getElementById("links")?.classList.toggle("hidden", !S.links);
  const sig = JSON.stringify([addV, S.analysis, S.trouble, S.tracks.length]);
  if (sig === addSig && where.childElementCount) return;
  addSig = sig;
  const lib = inLib(), steps = crumbs(f.path);
  // a folder with no folders in it is walked already: its own files are all there is under it
  if (f.path && !f.error && !f.dirs.length) under.set(norm(f.path), { files: f.files, truncated: false });
  fill(where,
    h("div", { class: "way" },
      ib("up", f.parent === null ? "This is the top" : f.parent ? "Up a folder" : "All drives", () => void goTo(f.parent ?? ""), { disabled: f.parent === null }),
      h("button", { class: `crumb${steps.length ? "" : " here"}`, text: "This computer", onclick: () => void goTo("") }),
      ...steps.flatMap((c, i) => [h("span", { class: "faint", text: "›" }), h("button", { class: `crumb${i === steps.length - 1 ? " here" : ""}`, text: c.name, title: c.path, onclick: () => void goTo(c.path) })]),
    ),
    f.path && !f.error && (f.dirs.length || f.files.length) ? h("label", { class: "allhere" },
      h("input", { type: "checkbox", "data-dir": f.path, onchange: (e: Event) => void pickDir(f.path, "this folder", (e.target as HTMLInputElement).checked) }),
      h("span", { class: "grow", text: f.dirs.length ? "Everything here, the folders too" : "Everything here" }),
      h("span", { class: "dim", text: [f.dirs.length ? plural(f.dirs.length, "folder") : "", f.files.length ? plural(f.files.length, "audio file") : ""].filter(Boolean).join(" · ") }),
    ) : null,
  );
  const dirRow = (name: string): HTMLElement => {
    const to = child(f.path, name);
    return h("div", { class: "row frow", "data-name": name, title: to, style: "cursor:pointer", onclick: () => void goTo(to) },
      // (a whole drive is not taken with one tick)
      f.path ? h("input", { type: "checkbox", "data-dir": to, title: "Everything in this folder", onclick: (e: Event) => e.stopPropagation(), onchange: (e: Event) => void pickDir(to, name, (e.target as HTMLInputElement).checked) }) : null,
      icon("folder"), h("span", { class: "grow ell", text: name }), h("span", { class: "dim cnt", "data-count": to }), icon("fwd"));
  };
  const fileRow = (x: Found): HTMLElement => {
    const have = lib.has(norm(x.path));
    return h("label", { class: "row frow", "data-name": x.path, title: x.path, style: "cursor:pointer" },
      h("input", { type: "checkbox", "data-file": x.path, disabled: have, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) ui.picked.add(x.path); else ui.picked.delete(x.path); tickAdd(); } }),
      icon("note"), h("span", { class: `grow ell${have ? " dim" : ""}`, text: fileName(x.path) }), have ? h("span", { class: "chip", text: "in the library" }) : null);
  };
  fill(list,
    S.trouble ? h("div", { class: "note bad", text: S.trouble }) : null,
    !S.analysis ? h("div", { class: "note bad", text: "The analysis is not set up on this machine: tracks can be added and played, but they get no show." }) : null,
    f.error ? h("div", { class: "note bad", text: f.error }) : null,
    ...f.dirs.map(dirRow),
    ...f.files.map(fileRow),
    !f.dirs.length && !f.files.length && !f.error ? h("div", { class: "empty" }, h("b", { text: "Nothing to add here" }), "This folder holds no folders and no audio files.") : null,
  );
  if (place) {
    const pl = place;
    place = null;
    const want = pl.row?.toLowerCase();
    const row = want ? [...list.querySelectorAll<HTMLElement>("[data-name]")].find((el) => el.dataset.name?.toLowerCase() === want) : undefined;
    if (pl.top !== undefined) list.scrollTop = pl.top; else row?.scrollIntoView({ block: "center" });
    row?.classList.add("came");
  }
  tickAdd();
}

/** The ticks, the counts and the bar under the list, set where they stand: the list is not rebuilt for a tick. */
function tickAdd(): void {
  const pane = $("pane"), bar = document.getElementById("addbar");
  if (!bar) return;
  const lib = inLib(), picked = [...ui.picked].map(norm);
  for (const el of pane.querySelectorAll<HTMLInputElement>("input[data-file]")) el.checked = ui.picked.has(el.dataset.file ?? "");
  for (const el of pane.querySelectorAll<HTMLInputElement>("input[data-dir]")) {
    const dir = el.dataset.dir ?? "", u = underOf(dir);
    let on = false, some = false, none = false;
    if (u) {
      const fresh = u.files.filter((x) => !lib.has(norm(x.path))), n = fresh.filter((x) => ui.picked.has(x.path)).length;
      on = fresh.length > 0 && n === fresh.length; some = n > 0 && !on; none = !fresh.length;
    } else { const k = norm(dir) + "\\"; some = picked.some((p) => p.startsWith(k)); }
    el.checked = on; el.indeterminate = some; el.disabled = ui.walking !== null || none;
  }
  for (const el of pane.querySelectorAll<HTMLElement>("[data-count]")) {
    const dir = el.dataset.count ?? "", u = underOf(dir);
    const text = ui.walking === dir ? "looking" : u ? (u.files.length ? plural(u.files.length, "track") : "no music") : "";
    if (el.textContent !== text) el.textContent = text;
  }
  const n = ui.picked.size;
  fill(bar, n
    ? h("div", { class: "tools" },
        h("div", { class: "grow" }, h("div", { text: `${plural(n, "track")} ticked` }), h("div", { class: "dim", style: "font-size:12px", text: `Roughly ${roughly(n * 4 * 90).replace("about ", "")} of analysis, one track at a time. They play as plain audio until then.` })),
        h("button", { class: "btn", text: "Clear", disabled: ui.busy, onclick: () => { ui.picked.clear(); tickAdd(); } }),
        h("button", { class: "btn primary", disabled: ui.busy, text: ui.busy ? "Adding" : `Add ${plural(n, "track")}`, onclick: () => void addPicked() }))
    : h("div", { class: "addhint dim", text: "Tick files, or a folder to take everything in it. Audio files can also be dropped anywhere on this page." }));
}

// -- the import queue

function fillImport(): void {
  const q = S.queue, list = $("list"), fx = S.fetches ?? [];
  const sig = JSON.stringify([q.paused, q.pausing, q.note, q.items.map((x) => [x.id, x.state, x.title, x.error, x.state === "running" ? x.stages.map((s) => s.status) : 0, x.state === "running" ? [x.stage, x.also] : 0]), fx.map((f) => [f.id, f.state, f.title, f.error, Math.round(f.pct * 50)])]);
  if (sig === impSig && list.childElementCount) return;
  impSig = sig;
  if (!q.items.length && !fx.length) return void fill(list, h("div", { class: "empty" }, h("b", { text: "Nothing is importing" }), "Tracks you add wait here while their shows are prepared."), h("div", { style: "text-align:center" }, h("button", { class: "btn primary", text: "Add music", onclick: () => { ui.tab = "add"; render(); } })));
  const running = q.items.find((x) => x.state === "running");
  const waiting = q.items.filter((x) => x.state === "queued" || x.state === "paused"), failed = q.items.filter((x) => x.state === "failed");
  const left = waiting.length + (running ? 1 : 0);
  const status = running ? (q.pausing ? (running.also?.length ? "Pausing when the two stages in hand end" : `Pausing when "${stageName(running.stage).toLowerCase()}" ends`) : "Importing") : q.paused && left ? "Paused" : left ? "Starting" : failed.length ? "Finished with errors" : "Fetching";
  // a link being fetched (server/fetch.ts): its share, then its names, then in the library; or why it failed
  const fetchRow = (f: FetchJob) => h("div", { class: "row", style: "align-items:flex-start" },
    h("div", { class: "grow" },
      h("div", { class: "t ell", text: f.title, title: f.url }),
      f.state === "failed" ? h("div", { class: "s", style: "color:#e6a4a4;white-space:normal", text: f.error ?? "The fetch did not finish." })
        : h("div", { class: "s ell", text: f.state === "fetching" ? (f.pct > 0 ? `Fetching the audio · ${Math.round(f.pct * 100)} %` : "Asking for the audio") : f.state === "adding" ? "Naming it and adding it to the library" : "In the library: its show is on the queue" }),
      f.state === "fetching" ? h("div", { class: `meter${f.pct > 0 ? "" : " busy"}`, style: "margin-top:6px" }, h("i", { style: f.pct > 0 ? `width:${Math.round(f.pct * 100)}%` : "" })) : null),
    h("div", { class: "acts", style: "display:flex" },
      f.state === "failed" ? ib("retry", "Try again", () => void act("fetch", { action: "dismiss", id: f.id }).then(() => act("fetch", { url: f.url }))) : null,
      f.state !== "done" ? ib("close", f.state === "failed" ? "Dismiss" : "Stop fetching", () => void act("fetch", { action: "dismiss", id: f.id })) : null));
  const controls: HTMLElement[] = [];
  if (running && !q.pausing) controls.push(h("button", { class: "btn", title: "Stop before the next stage: nothing is lost", onclick: () => void act("queue", { action: "pause" }) }, icon("pause"), "Pause"));
  if (running) controls.push(h("button", { class: "btn", title: "Stop at once: the stage in hand runs again on resume", onclick: () => void act("queue", { action: "stop" }) }, icon("stop"), "Stop now"));
  if ((q.paused || q.pausing) && left) controls.push(h("button", { class: "btn primary", onclick: () => void act("queue", { action: "resume" }) }, icon("play"), q.pausing ? "Keep going" : "Resume"));
  fill(list,
    h("div", { class: "head" }, h("h3", { class: "grow", text: status }), ...controls),
    h("div", { id: "imp-left", class: "crumbs" }),
    q.note ? h("div", { class: "note warn", text: `The queue was ${q.note}. Press Resume to carry on.` }) : null,
    fx.length ? h("div", { class: "sect", text: "From links" }) : null,
    ...fx.map(fetchRow),
    running ? h("div", { class: "note", text: "The analysis uses the graphics card too: a show playing meanwhile may stutter. Pause the import to watch one smoothly." }) : null,
    running ? h("div", { class: "current" },
      h("div", { style: "display:flex;gap:10px;align-items:baseline" }, h("div", { class: "grow ell", style: "font-weight:600", text: running.title }), h("span", { id: "imp-pct", class: "dim tnum" })),
      h("div", { id: "imp-sub", class: "dim ell", style: "margin:2px 0 8px;font-size:12px" }),
      h("div", { class: `meter${q.pausing ? " paused" : ""}` }, h("i", { id: "imp-bar" })),
      running.stages.length ? h("div", { class: "stages", title: running.stages.map((s) => `${STAGE_NAMES[s.stage] ?? s.stage}: ${s.status}`).join("\n") }, ...running.stages.map((s) => h("i", { class: s.status }))) : null,
      h("div", { style: "display:flex;justify-content:flex-end;margin-top:8px" }, h("button", { class: "ib", title: "Take this track off the queue", onclick: () => void act("queue", { action: "remove", id: running.id }) }, icon("close"), "Skip this track")),
    ) : null,
    waiting.length ? h("div", { class: "sect", text: "Waiting" }) : null,
    ...waiting.map((x, i) => h("div", { class: "row" },
      h("span", { class: "n tnum", text: i + 1 }),
      h("div", { class: "grow" }, h("div", { class: "t ell", text: x.title }), h("div", { class: "s ell", text: `${x.artist ? `${x.artist} · ` : ""}${x.state === "paused" ? "paused part-way: what finished is kept" : roughly(x.etaS)}` })),
      x.state === "paused" ? h("span", { class: "chip paused", text: "paused" }) : null,
      h("div", { class: "acts" }, i > 0 || running ? ib("top", "Do this one next", () => void act("queue", { action: "move", id: x.id, to: 0 })) : null, ib("close", "Take off the queue", () => void act("queue", { action: "remove", id: x.id }))),
    )),
    failed.length ? h("div", { class: "sect", text: "Could not be analysed" }) : null,
    ...failed.map((x) => h("div", { class: "row", style: "align-items:flex-start" },
      h("div", { class: "grow" }, h("div", { class: "t ell", text: x.title }), h("div", { class: "s", style: "color:#e6a4a4;white-space:normal", text: x.error ?? "The analysis did not finish." })),
      h("div", { class: "acts", style: "display:flex" }, ib("retry", "Try again", () => void act("queue", { action: "retry", id: x.id })), ib("close", "Dismiss", () => void act("queue", { action: "remove", id: x.id }))),
    )),
  );
}

// -- what is coming

let upDrag = -1, upSig = "";
function renderUpNext(): void {
  const el = $("upnext");
  el.classList.toggle("open", ui.upnext);
  if (!ui.upnext) { upSig = ""; return; }
  const t = current(), up = queue.upcoming();
  const sig = JSON.stringify([t?.id, t?.status, up.map((u) => [u.id, u.index, byId.get(u.id)?.status]), queue.shuffle, bestSig()]);
  if (sig === upSig) return;
  upSig = sig;
  fill(el, 
    h("div", { class: "head" }, h("h3", { class: "grow", text: "Play queue" }), up.length ? h("button", { class: "btn", text: "Clear", onclick: () => { queue.clearUpcoming(); save(); render(); } }) : null, ib("close", "Close (Q)", () => { ui.upnext = false; render(); })),
    h("div", { class: "list" },
      t ? h("div", { class: "sect", text: "Now" }) : null,
      t ? trackRow(t, { onplay: () => { seekTo(0); play(); } }) : h("div", { class: "empty" }, h("b", { text: "Nothing is playing" }), "Double-click a track in the library."),
      up.length ? h("div", { class: "sect", text: `Next · ${up.length}${queue.shuffle ? " · shuffled" : ""}` }) : null,
      ...up.map((u, i) => {
        const x = byId.get(u.id);
        if (!x) return null;
        return trackRow(x, {
          onplay: () => { queue.jump(u.index); load(queue.current, { play: true }); },
          extra: [ib("close", "Take off the queue", () => { queue.removeAt(u.index); save(); render(); })],
          attrs: {
            draggable: true,
            ondragstart: (e: DragEvent) => { upDrag = i; (e.currentTarget as HTMLElement).classList.add("drag"); e.dataTransfer?.setData("text/plain", String(i)); },
            ondragend: (e: DragEvent) => { upDrag = -1; (e.currentTarget as HTMLElement).classList.remove("drag"); document.querySelectorAll(".row.over").forEach((r) => r.classList.remove("over")); },
            ondragover: (e: DragEvent) => { if (upDrag >= 0) { e.preventDefault(); (e.currentTarget as HTMLElement).classList.add("over"); } },
            ondragleave: (e: DragEvent) => (e.currentTarget as HTMLElement).classList.remove("over"),
            ondrop: (e: DragEvent) => { e.preventDefault(); e.stopPropagation(); if (upDrag >= 0 && upDrag !== i) { queue.moveUpcoming(upDrag, upDrag < i ? i - 1 : i); save(); } upDrag = -1; render(); },
          },
        });
      }),
    ),
  );
}

// -- the transport

let barSig = "";
let scrubbing = false;
function renderBar(): void {
  const t = current(), game = ui.view === "game" ? gameUp()?.now() ?? null : null, level = levelNow(), stars = game?.levels.find((l) => l.id === level)?.stars;
  const sig = JSON.stringify([ui.view, level, stars, !!game, t?.id, t?.title, t?.artist, t?.status, queue.shuffle, queue.repeat, ui.upnext, show?.state, show?.seedUsed, t ? seedOf(t.id) : "", queue.length, ui.compare, ui.ask]);
  if (sig !== barSig) {
    barSig = sig;
    const seed = h("input", { id: "seed", class: "field tnum", inputMode: "numeric", placeholder: show?.seedUsed != null ? String(show.seedUsed) : "seed", value: t ? seedOf(t.id) : "", title: "The show's seed: another number is another show of the same song. Empty is the song's own.",
      onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); e.stopPropagation(); },
      onchange: () => { if (!t) return; const v = seed.value.replace(/\D/g, "").slice(0, 10); if (v) ui.seeds[t.id] = v; else delete ui.seeds[t.id]; save(); syncShow(); render(); } });
    const scrub = h("input", { id: "seekr", class: "grow", type: "range", min: 0, max: 1000, step: 1, value: 0, "aria-label": "Position",
      oninput: () => { scrubbing = true; const d = audio.duration || t?.durationS || 0; $("tnow").textContent = clock((scrub.valueAsNumber / 1000) * d); scrub.style.setProperty("--fill", `${scrub.valueAsNumber / 10}%`); },
      onchange: () => { const d = audio.duration || 0; if (d) seekTo((scrub.valueAsNumber / 1000) * d); scrubbing = false; } });
    const vol = h("input", { id: "vol", type: "range", min: 0, max: 100, step: 1, value: Math.round(ui.volume * 100), "aria-label": "Volume", oninput: () => { ui.volume = vol.valueAsNumber / 100; ui.muted = false; setVolume(); audio.muted = false; vol.style.setProperty("--fill", `${vol.valueAsNumber}%`); } , onchange: save });
    vol.style.setProperty("--fill", `${Math.round(ui.volume * 100)}%`);
    fill($("bar"), 
      h("div", { id: "now" }, t ? cover(t, "art") : h("div", { class: "noart" }), h("div", { class: "grow" }, h("div", { class: "t ell", text: t ? t.title : "Nothing playing" }), h("div", { class: "s ell", text: t ? sub(t) || " " : "Pick a track from the library" }))),
      h("div", { id: "mid" },
        h("div", { id: "keys" },
          ib("shuffle", "Shuffle", () => { queue.setShuffle(!queue.shuffle); save(); render(); }, { class: queue.shuffle ? "on" : "" }),
          ib("prev", "Previous (P)", () => prev(), { disabled: !t }),
          h("button", { id: "play", title: "Play or pause (space)", "aria-label": "Play or pause", onclick: () => toggle() }, icon("play")),
          ib("stop", "Stop and clear the show (X)", () => stop(), { disabled: !t }),
          ib("next", "Next (N)", () => next(false), { disabled: !t }),
          h("button", { class: `ib${queue.repeat !== "off" ? " on" : ""}`, title: `Repeat: ${queue.repeat}`, onclick: () => { queue.repeat = ({ off: "all", all: "one", one: "off" } as Record<Repeat, Repeat>)[queue.repeat]; save(); render(); } }, icon("repeat"), queue.repeat === "one" ? h("span", { style: "font-size:10px;font-weight:700", text: "1" }) : null),
        ),
        h("div", { id: "scrub" }, h("span", { id: "tnow", class: "tnum", text: "0:00" }), scrub, h("span", { id: "tend", class: "tnum", text: t?.durationS ? clock(t.durationS) : "0:00" })),
      ),
      h("div", { id: "right" },
        // (the planner's switches: the concert's alone)
        t?.status === "ready" && ui.view === "concert" ? (ui.ask?.id === t.id
          // (a note's or a link's switches: the show as it was seen, until the button is pressed)
          ? h("button", { id: "linesw", class: "btn small", text: ui.ask.ask ? "As noted" : "As built", title: `The show as the note or link had it${ui.ask.ask ? `: ${switchesOf(ui.ask.ask, PLANNER_SWITCHES).map((w) => `${w} off`).join(", ")}` : ""}. Press (O) for the compare button's own shows.`, onclick: () => nextBeams() })
          : h("button", { id: "linesw", class: `btn small${ui.compare === 0 ? " on" : ""}`, text: COMPARE[ui.compare].label, title: `The same song and seed two ways (O): ${COMPARE.map((c) => c.label).join(", then ")}. Press for the next.`, onclick: () => nextBeams() })) : null,
        // (the game's level, and its settings behind it)
        t?.status === "ready" && ui.view === "game" ? h("button", { id: "levelsw", class: "btn small", disabled: !game, title: "The game's level and settings", onclick: (e: MouseEvent) => { (e.currentTarget as HTMLElement).blur(); if (settings) closeSettings(); else openSettings(); } }, `${levelName(level)}${stars ? ` ${stars.toFixed(1)}` : ""}`) : null,
        t?.status === "ready" ? h("span", { id: "seedbox" }, seed, ib("dice", "Another show of this song (a new seed)", () => { if (!t) return; ui.seeds[t.id] = String(Math.floor(Math.random() * 1e9)); save(); syncShow(); render(); })) : null,
        ib("volume", "Mute (M)", () => { ui.muted = !ui.muted; audio.muted = ui.muted; save(); }, { id: "mutebtn" }),
        vol,
        ib("queue", "Play queue (Q)", () => { ui.upnext = !ui.upnext; render(); }, { class: ui.upnext ? "on" : "" }),
      ),
    );
  }
  renderBarLive();
}
function renderBarLive(): void {
  const play = document.getElementById("play");
  if (play) { fill(play, icon(wantsPlay() && !gameUp()?.now().over ? "pause" : "play")); play.classList.toggle("wait", !!waiting); play.title = waiting ? "Loading the show (space cancels)" : "Play or pause (space)"; }
  const m = document.getElementById("mutebtn");
  if (m) fill(m, icon(audio.muted || ui.volume === 0 ? "mute" : "volume"));
  renderDriving();
  const end = document.getElementById("tend");
  if (end && Number.isFinite(audio.duration) && audio.duration > 0) end.textContent = clock(audio.duration);
  renderTime();
}
function renderTime(): void {
  if (scrubbing) return;
  const scrub = document.getElementById("seekr") as HTMLInputElement | null, now = document.getElementById("tnow");
  const d = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : current()?.durationS ?? 0;
  const x = d > 0 && cur ? Math.min(1, audio.currentTime / d) : 0;
  if (scrub) { scrub.value = String(Math.round(x * 1000)); scrub.style.setProperty("--fill", `${(x * 100).toFixed(2)}%`); }
  if (now) now.textContent = clock(cur ? audio.currentTime : 0);
  renderDebug();
}

// -- the game's settings, over the bar's end

/** The box while it is open: what it shows, set where it stands (built again it would drop a slider in the hand). */
let settings: { box: HTMLElement; set: () => void } | null = null;
function closeSettings(): void { settings?.box.remove(); settings = null; }
function renderSettings(): void { if (settings) { if (gameUp()) settings.set(); else closeSettings(); } }
function openSettings(): void {
  if (settings || !gameUp()) return;
  const now = () => gameUp()!.now();
  const levels = LEVELS.map((id) => {
    const stars = h("span", { class: "tnum" }), best = h("i", { class: "tnum" });
    return { id, stars, best, key: h("button", { class: "lv", role: "radio", onclick: (e: MouseEvent) => { (e.currentTarget as HTMLElement).blur(); gameUp()?.set({ level: id }); } }, h("b", { text: levelName(id) }), stars, best) };
  });
  const tick = (label: string, title: string, on: () => boolean, set: (on: boolean) => void) => {
    const box = h("input", { type: "checkbox", onchange: () => { set(box.checked); box.blur(); } });
    return { row: h("label", { class: "opt", title }, box, h("span", { text: label })), show: () => { box.checked = on(); } };
  };
  const slide = (label: string, title: string, k: "up" | "thick" | "change" | "air" | "pic", r: DialRange, says: (v: number) => string) => {
    const out = h("span", { class: "tnum dim out" });
    const bar = h("input", { type: "range", min: r.min, max: r.max, step: r.step, "aria-label": label, oninput: () => { gameUp()?.set({ [k]: bar.valueAsNumber }); }, onchange: () => bar.blur() });
    return { row: h("label", { class: "opt", title }, h("span", { class: "name", text: label }), bar, out), show: () => { const v = now().dials[k]; if (document.activeElement !== bar) bar.value = String(v); bar.style.setProperty("--fill", `${((v - r.min) / (r.max - r.min)) * 100}%`); out.textContent = says(v); } };
  };
  const { ranges } = now();
  const rows = [
    tick("Practice: crashes never end the run", "They drain the city's lights all the same, but the last of them stays on", () => now().dials.practice, (practice) => gameUp()?.set({ practice })),
    tick("Autopilot (B)", "It drives itself until you steer. A run it has driven in is not kept", () => now().auto, (auto) => gameUp()?.set({ auto })),
    slide("Camera height", "How high over the road the camera is", "up", ranges.up, (v) => `${v} m`),
    slide("Traffic", "How many of the cars that force nothing are on the road", "thick", ranges.thick, (v) => `${Math.round(v * 100)} %`),
    slide("Lane change", "How long the car takes from one lane to the next", "change", ranges.change, (v) => `${v.toFixed(2)} s`),
    slide("Whoosh", "How loud the air of a car is as you pass right beside it", "air", ranges.air, airSays),
    slide("Picture size", "How large the picture is drawn: smaller is quicker on a slower graphics card, and softer", "pic", ranges.pic, (v) => `${Math.round(v * 100)} %`),
    tick("Gamepad rumble", "A gamepad shakes on a crash, and lightly with the kick", () => now().dials.rumble, (rumble) => gameUp()?.set({ rumble })),
  ];
  const keys = h("span", { class: "grow" });
  const moved = h("div", { class: "s", text: "With the traffic or the lane change moved, a run is not kept as a best." });
  const box = h("div", { id: "gameset", role: "dialog", "aria-label": "The game's settings" },
    h("div", { class: "head" }, icon("wheel"), h("span", { class: "grow", text: "The game" }), ib("close", "Close (Esc)", () => closeSettings())),
    h("div", { class: "lvs", role: "radiogroup", "aria-label": "Level" }, ...levels.map((l) => l.key)),
    ...rows.map((r) => r.row),
    moved,
    h("div", { class: "foot" }, keys, h("button", { class: "btn small", text: "Reset", title: "The camera, the traffic and the lane change as the game first has them", onclick: (e: MouseEvent) => { (e.currentTarget as HTMLElement).blur(); gameUp()?.reset(); } })),
  );
  settings = { box, set: () => {
    const g = now();
    for (const l of levels) {
      const at = g.levels.find((x) => x.id === l.id);
      l.key.classList.toggle("on", g.dials.level === l.id); l.key.setAttribute("aria-checked", String(g.dials.level === l.id));
      l.stars.textContent = at?.stars == null ? "..." : at.stars.toFixed(1);
      l.best.textContent = at?.best ? points(at.best.score) : "not played";
    }
    for (const r of rows) r.show();
    moved.classList.toggle("hidden", !g.moved);
    keys.textContent = g.pad ? "Stick, D-pad or shoulders steer, Start pauses, Back starts again" : "Left and right or A and D steer, Space pauses, R starts again";
  } };
  settings.set();
  document.body.append(box);
}

// -- the card: a track without a show yet, a show coming up, nothing playing

let cardSig = "";
function renderCard(): void {
  const t = current(), it = t ? item(t.id) : undefined;
  const ahead = t ? S.queue.items.filter((x) => x.state === "queued" || x.state === "paused").findIndex((x) => x.id === t.id) : -1;
  const sig = JSON.stringify([t?.id, t?.title, t?.artist, t?.album, t?.status, t?.error, show?.state, show?.error, it?.state, ahead, S.queue.paused, S.queue.pausing, loaded, S.tracks.length > 0, !!waiting, show?.view]);
  if (sig === cardSig) return;
  cardSig = sig;
  card.className = "";
  if (!t) {
    fill(card, 
      h("div", { class: "noart" }, icon("note")),
      h("h1", { text: "Refract" }),
      h("div", { class: "what", text: !loaded ? "Loading the library" : S.tracks.length ? "Pick a track to start the show." : "Add some music to get started." }),
      h("div", { class: "acts" }, h("button", { class: "btn primary", text: "Open the library", onclick: () => { ui.tab = "library"; ui.drawer = true; render(); } }), h("button", { class: "btn", text: "Add music", onclick: () => { ui.tab = "add"; ui.drawer = true; render(); } })),
    );
    return;
  }
  const head = [cover(t, "big"), h("h1", { text: t.title }), sub(t) ? h("h2", { text: sub(t) }) : null];
  if (t.status === "ready") {
    if (show?.state === "ready") { card.className = "gone"; return; }
    const name = viewOf(viewNow()).name.toLowerCase();
    card.className = "over";
    if (show?.state === "failed") return void fill(card, ...head, h("div", { class: "what", style: "color:#f0b1b1", text: `The show could not start. ${show.error ?? ""}` }), h("div", { class: "acts" }, h("button", { class: "btn primary", text: "Try again", onclick: () => { if (show) show.state = "loading"; show = null; syncShow(); render(); } })));
    return void fill(card, ...head, h("div", { class: "what", text: waiting ? `Loading the ${name}` : `The ${name} is coming up` }), waiting ? h("div", { class: "meter busy" }, h("i")) : null);
  }
  // no show yet: plain audio, and where its analysis stands
  let what: string, meter: HTMLElement | null = null;
  const acts: HTMLElement[] = [];
  if (t.status === "analysing" && it) { what = "Preparing its show. It plays as plain audio until then."; meter = h("div", { class: `meter${S.queue.pausing ? " paused" : ""}` }, h("i", { id: "card-bar" })); }
  else if (t.status === "queued") { const n = S.queue.items.filter((x) => x.state === "queued" || x.state === "paused").findIndex((x) => x.id === t.id); what = S.queue.paused ? "Waiting for its show: the import is paused." : `Waiting for its show${n > 0 ? `: ${n} track${n === 1 ? "" : "s"} ahead of it` : ""}. It plays as plain audio until then.`; if (S.queue.paused) acts.push(h("button", { class: "btn primary", text: "Resume the import", onclick: () => void act("queue", { action: "resume" }) })); }
  else if (t.status === "paused") { what = "Its analysis is paused part-way. What finished is kept."; acts.push(h("button", { class: "btn primary", text: "Resume the import", onclick: () => void act("queue", { action: "resume" }) })); }
  else if (t.status === "failed") { what = `Its analysis did not finish. ${t.error ?? ""}`; acts.push(h("button", { class: "btn primary", text: "Try again", onclick: () => void act("queue", { action: "retry", id: t.id }) })); }
  else { what = "This track has not been analysed, so it has no show: it plays as plain audio."; acts.push(h("button", { class: "btn primary", text: "Analyse it", onclick: () => void act("queue", { action: "analyse", id: t.id }) })); }
  fill(card, ...head, h("div", { id: "card-what", class: "what", text: what }), meter, acts.length ? h("div", { class: "acts" }, ...acts) : null);
}

// ---------------------------------------------------------------- files dropped on the page

let dragDepth = 0;
const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes("Files");
window.addEventListener("dragenter", (e) => { if (hasFiles(e)) { dragDepth++; $("drop").classList.add("on"); } });
window.addEventListener("dragleave", (e) => { if (hasFiles(e) && --dragDepth <= 0) { dragDepth = 0; $("drop").classList.remove("on"); } });
window.addEventListener("dragover", (e) => { if (hasFiles(e)) e.preventDefault(); });
window.addEventListener("drop", (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault(); dragDepth = 0; $("drop").classList.remove("on");
  const files = [...(e.dataTransfer?.files ?? [])].filter((f) => /\.(mp3|flac|wav|m4a|aac|ogg|opus|wma|aiff?)$/i.test(f.name));
  if (!files.length) return void toast("Those are not audio files the analysis can read", true);
  void (async () => {
    let added = 0;
    for (const [i, f] of files.entries()) {
      toast(`Copying ${i + 1} of ${files.length}: ${f.name}`, false, 2500);
      try {
        const r = await fetch(`/api/player/upload?name=${encodeURIComponent(f.name)}`, { method: "POST", body: f });
        const j = (await r.json()) as { added?: Track[]; error?: string };
        if (!r.ok) throw new Error(j.error ?? String(r.status));
        added += j.added?.length ?? 0;
      } catch (err) { toast(`${f.name}: ${(err as Error).message}`, true); }
    }
    toast(`${added} track${added === 1 ? "" : "s"} added`);
    ui.tab = "import"; ui.drawer = true;
    apply(await api<PlayerState>("state"));
  })();
});

// ---------------------------------------------------------------- start

const saved = restore();
// (until the library has come and the track is loaded, what the last sitting left is what a save writes again: a page
// that goes away at once, as when the dev server restarts and it reloads twice, forgets neither the place nor the playing)
placing = saved.t > 0 ? saved.t : null;
resuming = saved.resume;
if (new URLSearchParams(location.search).get("debug") === "1") ui.debug = true;
setVolume(); audio.muted = ui.muted;
render();
let first = true;
function onState(s: PlayerState): void {
  apply(s);
  if (!first) return;
  first = false;
  resuming = false;
  if (linked) return;
  // back where the last session stopped; not playing (a click starts it) unless the page was only reloaded mid-song
  if (queue.current && byId.has(queue.current)) load(queue.current, { play: saved.resume, at: saved.t });
  else if (!S.tracks.length) { placing = null; ui.drawer = true; ui.tab = "add"; render(); }
  else { placing = null; ui.drawer = true; render(); }
}
const offline = h("div", { id: "offline", class: "toast bad hidden", text: "The player lost its server: start Refract again (start.cmd)." });
document.body.append(offline);
function listen(): void {
  const es = new EventSource("/api/player/events");
  es.onmessage = (m) => { offline.classList.add("hidden"); try { onState(JSON.parse(m.data) as PlayerState); } catch { /* a line cut short: the next one is whole */ } };
  // (a stream the browser has given up on, as when a restarting server answers it with a page, is opened again: the
  // browser retries only a stream that dropped)
  es.onerror = () => { offline.classList.remove("hidden"); if (es.readyState === EventSource.CLOSED) { es.close(); setTimeout(listen, 2000); } };
}
api<PlayerState>("state").then(onState).catch((e) => { const said = String((e as Error)?.message ?? ""); if (said.startsWith("The player did not start")) offline.textContent = said; offline.classList.remove("hidden"); console.error(e); }).finally(listen);
