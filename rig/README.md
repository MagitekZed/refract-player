# Refract rig — engine spike A (Three.js on WebGPU)

The gate from [docs/PLAN.md](../docs/PLAN.md): can a TypeScript / Three.js / WebGPU renderer show beam
volumes through haze for all 49 moving heads at 60 fps at 1440p on the RTX 4070 Ti, driven by a cue sheet,
within the taste rules? This folder is that spike. It is not the renderer; it is the evidence. The gate
passed and the engine was chosen; the spike was then extended along the engine asks in
[docs/LOOK-REFERENCES.md](../docs/LOOK-REFERENCES.md) (lasers that light the haze, structured haze, laser
mounts anywhere in the room, a camera in the crowd), keeping the signed-off froxel look.

## The player (Phase 3, first cut, 2026-11-11)

```bash
cd rig
npm run dev        # then open http://localhost:5191/
```

**The pages (2026-11-18).** The owner: "can we update it so that the base url is the main player and then there's a
menu to switch to all of our spikes and tools?" The player is the base URL (`index.html`; it was `player.html`), and
the rig's own page, which had the base URL, is `/rig.html`. Every page has the pages menu: on the player the grid
button on the top bar, on the others a button named for the page (the rig page: at the head of its panel; the rest: at
the start of their controls). The list is [src/pages.ts](src/pages.ts):

| | page | what it is for |
|---|---|---|
| | **Player** `/` | the library, the import queue and the show |
| Tools | **Rig page** `/rig.html` | one show with its loop, its seek and every dial ([Run it](#run-it)) |
| | **Wall preview** `/wall.html` | the LED wall's picture on its own |
| | **Palettes** `/palettes.html` | the colours a song's seeds draw |
| Spikes | **Band** `/band.html` | the players and their gear up close |
| | **Drummer** `/drummer.html` | the drummer's body on the kit's hits |
| | **Props** `/props.html` | the stage's objects, as they are against rebuilt |
| Another server | **Song map viewer** `localhost:5190` | a song's analysis as lanes (`viewer/`, `npm run dev` there; the menu says so while it is not up, and opens it in a new tab) |

A page opens on the song the page left has in hand: from the player the track that is playing, and for the rig page and
the wall preview that show's seed; between the tools, the `?track=` (and `&seed=`) of the address. They are links, so a
middle click or ctrl+click opens one beside the page. The menu on a tool's page is a script of its own
([src/page-menu.ts](src/page-menu.ts)), so the way out is there when the page's own script has failed. The addresses
from before still land, by a redirect of the dev server's (`redirectOf`): `/player.html` goes to `/`, and the base URL
asked as the rig page was (`/?scene=house&track=...`, any of the rig page's parameters) goes to `/rig.html` with the
same query. The `?scene=...` addresses written through this file and the planner's are the rig page's: put them after
`/rig.html`. A new page: its HTML file here, a line in `PAGES`, and in the file an element with the id `pages` and the
menu's script ([src/pages.test.ts](src/pages.test.ts) holds each to it). The palettes page takes a library track now
as the others do (the player's server asks the planner with the library's own map: `palettes <slug> --map <file>`).

The owner, 2026-11-11: "lets build the player features first. we should have robust features like playlists, and we
should consider that adding songs takes a while when building the song selector and progress bars, as well as being
able to pause and resume (as best as possible) ... i wanna be able to go and listen to some more music and test it
out more to get a feel for everything." [docs/PLAN.md](../docs/PLAN.md), Phase 3, is the brief.

**What it is.** The player's page (`index.html`, the base URL) stays up from track to track and owns the audio. The show
is the rig page in a frame (`/rig.html?...&embed=1`), reloaded for each track and run on the player's clock: the frame reads the audio
element's own time every frame, so the show cannot drift from what is heard. A track that has a show starts when the
show is up (a second or two: the owner, 2026-11-12, "it takes a moment to load the show, but the music starts playing
immediately. we should adjust that so that it can load the show first. the exception being if a show is still being
imported"): the play button pulses and the card says the show is loading; a show that fails, or is not up in fifteen
seconds, does not keep the music. A track without a song map yet plays as plain audio at once on a card that says
where its analysis stands, and takes its show the moment the analysis lands, the music going on (the audio moves from
the file to the decoded mix at the same place: the mix is the clock the map is on).

- **Library.** Every track the player knows: the repo's eval tracks (a map in `maps/`, listed as they are) and the
  owner's own. Search, three orders, a menu per track (play next, add to the queue, add to a playlist, analyse or try
  again, take off the import queue, remove from the library: its file and its analysis are kept).
- **Adding music.** One view of a folder: the folders in it and its audio files together, each with a tick (the
  owner, 2026-11-12: "the browse/find music thing is kind of weird ... seems like those could be integrated
  together"). A row opens a folder; a folder's tick takes every audio file under it, its folders walked (the count is
  shown beside it; a walk stops at 5000 files or four seconds and says so); "Everything here" takes the folder in hand.
  The ticks hold from folder to folder, files already in the library are marked and cannot be ticked, and the bar
  under the list says how many are ticked and what they cost in analysis time before "Add" sends them to the import
  queue. The way to the folder is on a line of steps, each a button, with "up" beside it: going up, the list comes
  back where it was left with the folder just left marked (the owner: "when going back up a folder step, try and keep
  the same spot in the list instead of snapping back to the top"). A path typed or pasted opens it (a file's path opens
  its folder with the file ticked). Or drop audio files on the page (their bytes are kept in `<library>/inbox`).
  A browser page cannot ask Windows for a folder's path, so the list is the server's reading of the disk
  (`/api/player/browse`); that the first cut had two views of it was a choice, not a limit.
- **Music from a link** (2026-12-04; the owner: "can we create a built in tool that uses like yt-dl or something like
  that to get the audio from a youtube video and make a concert out of it?"). The box at the top of Add music takes a
  video's link (YouTube's, or any site [yt-dlp](https://github.com/yt-dlp/yt-dlp) knows): yt-dlp fetches the audio as
  the site keeps it (YouTube's Opus as `.opus`, no second encoding), with the video's picture and facts
  ([server/fetch.ts](server/fetch.ts)). The file is named and tagged from them: the song's own names where the site
  has them (YouTube Music's uploads), else the video's title read as "Artist - Title" with the upload's words taken
  off ("(Official Video)", "[4K]", "| Lyrics"; "(feat. ...)" and "(Live at ...)" stay), the channel the artist where
  the title names none ("- Topic" and "VEVO" taken off). It lands in `<library>/youtube/<video id>/` with the picture
  cut square beside it as `cover.jpg` and a `link.json` of where it came from, and is then added like any file, on
  the import queue. The fetch shows on Importing ("From links": its share, then its names; a failure says yt-dlp's
  own words, with Try again). A playlist's link takes its one video; a live stream or anything over 30 minutes is
  turned down. yt-dlp is the machine's own: `winget install yt-dlp.yt-dlp` (or `REFRACT_YTDLP` names it), found at
  each fetch; YouTube's pages need a script run to give their audio, which yt-dlp does with Node (`--js-runtimes
  node`). Opus files keep their tags on the audio stream, so the tags are read there too where the container has none
  (an `.ogg` or `.opus` of the owner's own as well).
- **The import queue.** One track at a time through the analysis, which takes the whole GPU. Since 2026-11-14 it
  is one `refract worker` kept from track to track, its models loaded once, running two stages at a time (the
  graphics card's and the processor's), with its Python packages on an SSD where the local configuration names a
  folder for them (`venv` in `analysis/tracks.local.json`): a four-minute track that took 452 s takes 149 s as the
  first of a queue and 118 s after that (measured with nothing else on the card; `analysis/README.md` has the
  table). The worker is let go half a minute after the queue has nothing for it, so the card and the RAM its models
  hold are the show's again. `REFRACT_ANALYSIS_WORKER=0` is the switch back to `refract analyze`, a process per
  track and per stage, one stage after another. The player shows the track in hand, its stage by name (two, when two
  are in hand), a progress bar and the time left (per-stage rates measured on the eval tracks, corrected by every
  run the queue sees; with two lanes the wait is the longer lane's), a dot per stage, the tracks waiting and those
  that failed with what the analysis said last. The bar keeps moving through a stage that runs long (it counts a
  stage by its clock up to four fifths of what it was expected to take and creeps from there; the owner,
  2026-11-14, of the bar as it was: "it's been stuck at 90% for almost 2 minutes"), paces the card's stages by how
  the card is doing on this track, and where a stage has run past its expectation says "3:10 so far, longer than
  usual" in place of a time left. The two notes stages go by what they say instead (2026-11-15): their time goes
  with the notes they write and not with the song's length, which nothing knows beforehand, but the analysis says a
  word for each five seconds of the song it has written (`progress` events; `analysis/README.md`), so the bar moves
  a piece at a time through that stage's share and the wait is the pieces left at the pace they have come at
  (leaning at first on what a song of that length was expected to take, as if four pieces had been timed at it: a
  song's opening is often its sparsest part, and its first pieces come quicker than the rest will). A dense song
  is then slow and not "late", and a sparse one is not waited for longer than it takes. Played back over four
  notes stages recorded a second at a time, the wait was off by 38 s on average told from the song's length and
  by 14 s told this way; it is still off by a minute early in a song that opens quietly and then fills up. The card's load is read from the separation alone, for the same reason: a notes stage that took four
  times what was expected is a song with four times the notes, not a busy card. A queue started the old way
  (`REFRACT_ANALYSIS_WORKER=0`) says no such words and its notes stages go by their clock.
  **The show beside an import.** The analysis and the show share the card. While a track is being analysed the show
  is drawn at 33 frames a second (`rig/src/pace.ts`; the owner: "lets go with 33 fps"; every third refresh of a
  100 Hz screen, every second of a 60 Hz one), and at every refresh again when the queue has nothing in hand.
  Measured with a show playing: the card's stages take about twice as long as on a free card at 60 frames a second
  and about 1.4 times as long at 33. A paused show costs the card nothing and a stopped one gives its memory back
  too (**Playing**, below).
  **Pause** stops before the next stage: nothing is lost, and it takes effect when the stage in hand ends (two to
  four minutes at the longest). **Stop now** ends it at once: that stage runs again on resume, the stages before it
  are cached. **Resume** starts where it stopped. The queue is saved on every change; after the server restarts it
  comes back paused with whatever was running marked as interrupted, so the GPU is never taken unasked.
- **Playlists.** Named, ordered lists: made from the playlists tab or from a track's menu, renamed in place,
  reordered by dragging, played in order or shuffled, deleted with two presses.
- **Notes while watching** (2026-12-04; the owner: "Start with notes", of the plan of 2026-11-28: "screenshot every
  time, discarded if i cancel the feedback"). **G** (or the pen on the top bar) while a show is up opens a box over
  the stage: a thumbs up or down, a line, Enter keeps it and Esc drops it; the music plays on. A note keeps the moment
  (`server/notes.ts`: the track, the time, the bar (the sheet's, from 0) and beat, the seed, the planner's switches
  that were off, the planner, the shot on screen and whether it was held) and a 640-pixel JPEG of the frame the show
  drew next (`__rig.capture`, read before the canvas goes to the screen; a paused show draws it). They are kept in
  `<library>/notes.json`, the pictures in `<library>/notes/`. The **Notes** tab lists them, the newest first, with
  their pictures: a click plays the moment again (the same track, seed and switches, from three seconds before), and
  each can be marked done, its link copied, or deleted with its picture. A tuning session reads the file and opens
  each moment on the rig page.
- **The camera menu, and the free camera** (2026-12-04; the owner, 2026-11-28: "the free camera ... should be built
  along with the camera menu, so that the user can select a camera to watch or go to free mode"; a camera chosen is a
  jump cut, a held house camera stands still, the free camera looks round while a button is held; built on "lets do
  it"). **C** (or the camera on the top bar) opens the menu: the show's own camera (the director), the free camera,
  the house's fourteen cameras by name, and close on each player this song has on the stage (`close-<role>`, from
  their marks). A choice is held (`__rig.camera`) until another, or **Esc**, gives the camera back to the show; it is
  kept from song to song (a player a song has not gives the director's, and says so) and over a reload. **The free
  camera** ([src/free-camera.ts](src/free-camera.ts)) starts from the shot on screen: a mouse button held and dragged
  looks round (eased after the hand; 0.3 degrees a pixel, doubled on 2026-12-04), W and S the way it looks,
  climbing or diving with it (the owner, 2026-12-04: "forward and back move in the direction you're looking including
  height"), A and D level to the sides, E up and Q down,
  Shift three times as fast, the wheel zooms (20 to 90 degrees); its moves ease in and out. It is kept in the hall:
  within its walls and under the house trusses (13 m), over the crowd's heads (1.9 m) from the crowd's first row back
  and 0.6 m over the stage's floor, out of the balconies' slabs and fronts, and it slides along the stage's gear and
  the players (the solids the lasers stop on), an axis at a time. Its view is the preset `free`, written every frame,
  so the crowd's detail, the shadows and the haze follow it; every piece's small detail stays on while it flies (a
  shot's detail is chosen where the shot starts; a moving camera would make it pop). While it flies the movement
  keys are its own, on the player's page and on the show's (the player's D, Q and the rest are not asked); **C** or
  **Esc** lands it. Its place is kept, so the next song flies on from there. Not in it: the house trusses over the
  stage (the portal at 11 m) are not solid to it. (The haze grid starts 2 m from every camera's lens, this one's too;
  measured on 2026-11-09 it barely shows, at most 3/255 with `__rig.fogRange({ near: 0.5 })`, the fix if it ever does.)
  `scripts/bench-free.mjs` times it across the hall on the headless bench: 81 views a song, three heights, looking at
  the stage and back at the crowd. 2026-12-04 at 1440p: Sandstorm's climax worst p95 12.82 ms (11 m up over the
  crowd's front, looking back over it), Becoming Insane's 12.87 ms (6 m up over the stage, 5 m behind its edge,
  looking out over the crowd), under the 16 ms line; the costly views lie on the centre line. A menu (this one, the tools, a
  track's) closes on a press anywhere, the show too, and on **Esc** with the show focused (it passes the key up).
- **A link to the exact show** (2026-12-04, with the notes; the owner's list of 2026-12-03: "a link to the exact show:
  song, seed, switches, camera and time in one address"). The link on the top bar copies
  `/?show=<slug>&seed=<n>&t=<s>` with the planner's switches that were off (`&held=0`, as the rig page takes them) and
  a camera held by hand (`&cam=`) ([src/player/showlink.ts](src/player/showlink.ts)). The player opened at one loads
  that track there, paused, its show written with that seed and those switches, and drops the link from its address.
  The compare button says **As noted** while a note's or a link's switches hold the show (its title names them); the
  button's own shows come back with a press, or with another track.
- **Concert or night drive** (2026-12-19; the owner: "we just want to have an easy and seamless way to switch between
  concert and night drive and have it all look good"). The switch in the middle of the top bar, or **V**, shows the
  songs as the one or the other ([src/player/views.ts](src/player/views.ts)), kept from song to song. Both are pages
  in a frame on the player's clock ([src/show-view.ts](src/show-view.ts): what the player gives such a page, and what
  it gives back), with the song's one seed, so its colours are the same in both. Each has its own cameras on the C
  menu (the drive has no free camera), and a note or a link says which it was taken in (`&view=drive`).
  - **A switch while a show plays:** the other comes up in a second frame behind it, the music and the show in front
    going on, and the one in front then fades off it in 0.9 s. The one that was left stays behind, at rest and not
    drawn, till the song changes: a switch back is there in a tenth of a second. One that fails leaves the show in
    front, and says so. While an import runs nothing is loaded behind or kept: the analysis needs the card's memory.
  - **Measured** (the pane at 2126 x 1232, warm caches): the drive up behind the concert in 4.4 to 5.2 s (Sandstorm,
    Children, Get Lucky), the concert behind the drive in 3.3 s (Children). No music lost. The longest the show in
    front stood still: 0.3 s, once. The card's memory 7.3 GB with both up, of which some 4.5 GB was in use before; it
    stays there over ten switches.
  - **The drive's load**, 8.1 s on its own page before and 4.4 s now: its pipelines made ahead, as the concert's are,
    one thing of each kind with the mirrors left out (what shows the city mirrored draws it again on the spot, every
    pipeline of it on the process that draws the browser's pages: 1.8 s of every page standing still); then a frame
    over each section still to come, where it was three over each. The build takes breaths (pace.ts), its long plans in
    steps (`planGridSteps`).
  - **What moves on the card while a show loads moves in steps.** A smooth CSS animation has the browser draw at every
    refresh of the screen, and what a load asks of the graphics process waits behind it: the drive under the card came
    up in 15 s beside the smooth bar, 4.6 s beside one in steps, 4.5 s beside none; Sandstorm's concert in 4.2 s and
    3.3 s, Get Lucky's in 7.9 s and 6.7 s.
  - **In the debug mode (D)** the top bar's line starts with the drive's frames a second and the longest of the last
    second's ("60 fps, longest frame 17 ms"; "not drawing" a few seconds into a pause: `paceOf`, pace.ts). The
    concert has its own readout.
- **The night drive as a game** (2026-12-23; docs/DRIVE-GAME-PLAN.md): the third place on the top bar's switch, or **R**; on
  its own page `drive.html?game=1&track=<slug>`, or "play it as a game" on the drive's page. Four lanes of slower cars going the player's way, each
  reached on something heard; the player steers round them. Left/right or A/D steer, space plays, B is an autopilot, R starts again, H hides
  the controls; dials for the level (`&level=easy|normal|hard|expert`), the traffic, the camera's height, the lane change, the
  whoosh of the cars passed right beside and a gamepad's rumble. A gamepad steers by its left stick, D-pad, shoulders and triggers; A starts
  and goes on, Start pauses, Back starts again, Y goes to the next song (`game-pad.ts`).
  Expert has Hard's traffic and three things of its own: gaps that open just before the beat, cars that change lanes ahead, and forks with a dead end.
  Each row of cars is scored by how late the player left its lane (razor, close, clean) times a streak; a card before and
  after the song (`game-score.ts`), the best run of each song and level kept with the library (`scores.json`, server/scores.ts;
  a browser's own from before go up as a game loads there: `game-bests.ts`).
  Crashes drain the city's power, which its lights show, and dodges bring it back; with none left the run is over, but in
  practice (`game-power.ts`; the muffled second after a crash: `game-sound.ts`). A car passed right beside is worth 10 points
  and is heard: noise from its side, as loud as the song's own spectrum there asks (`game-whoosh.ts`; `heard` in
  `spectrum.ts`). Boards beside the road show the streak from five in a row (`game-boards.ts`, drawn by `city.ts`'s signs).
  Roadworks shut an outer lane for as long as a note is held (`game-works.ts`, drawn by `game-works-draw.ts`): driven into they
  push the car back out, and the lane beside them brings back power. A slalom goes across the road in three quick steps on
  three notes of a run, a drum fill's or a tune's (`game-slalom.ts`, its arrows drawn by `game-slalom-draw.ts`); a weave goes
  back and forth along a whole passage, and driven whole gives star power, double points for ten seconds (`game-score.ts`).
  In the player it waits on its card at the song's start, whatever was playing: left before it is begun, the song is given
  back as it was. While it is driven the player's bars and most of its keys are away (Escape pauses); its level and
  settings are at the end of the player's bar; the queue waits at the result (N goes on). `GameSeat` (show-view.ts) is
  what it has of the player's, `clockOf` (views.ts) what each view is told of the song. `game-plan.ts` turns a song into its traffic and checks that it can be driven, `game.ts` is the
  run (steering, crashes, the autopilot's hands), `game-page.ts` the page; `city.ts` draws the cars it is given
  (`opts.game`).
- **Playing.** A play queue (what a double-click in a list starts: that list from that track), next and previous,
  shuffle, repeat off / all / one, seek, volume, the queue panel with its own reordering, the media keys. The seed
  box beside the volume plays another show of the same song (the dice draws one). Keys: space, the arrows (5 s, 30 s
  with shift, the track with ctrl), N, P, X (stop), L (the library), Q (the queue), M, F, G (a note), C (the cameras), V (concert or night drive), R (the game), H (the show alone; the
  mouse brings the controls back). The session is remembered: the queue, the place, the volume; a page reloaded
  while it plays (a change to the player's own code does that on the dev server) plays on from where it was.
  **Stop** (the square beside play, or **X**) ends the music and takes the show off the screen: the card is free
  and the show's memory on it is given back (the owner, 2026-11-14: "even a paused show seems to still have the gpu
  in use. i had a show paused and a 5 minute song still took 7 minutes to import, so need to be able to clear the
  screen"). The play queue keeps its place, and play starts its track again from the top.
  **A paused show is not drawn** (`pace.ts`, `Rest`; the owner: "make a paused show stop redrawing too, as long as
  that won't result in stutter or needing a second or two to resume playback"). It was a still picture drawn sixty
  times a second. Now it is drawn for a second and a half after anything last changed (the heads finish easing)
  and then not at all, until the music plays, the place in the song moves, or the page is touched (a key, a click,
  a dial: the debug mode's dials and camera keys each wake it, and it settles again). The frames are still offered
  and looked at, so nothing has to start up: measured in the app's pane, the first frame after play came 20 to
  27 ms after the press (the next refresh or the one after) following rests of four seconds, a minute and a half
  and three minutes, with no frame late in the seconds after; the card at rest reads as it does with no show at
  all (4 to 5%), and its clock does not drop.
  **A song's load does not hold the window still** (2026-11-21; the owner: "the app tends to hang for a second or
  two while it loads. we could smooth that out"). Measured first (`node scripts/loadtime.mjs`: the player in headless
  Chrome on the card, songs picked the way a double click does): the wait for the planner is half a second and was
  never the hang. The hang was the show's first frame. Every material's shader was written in that one frame, on
  the thread the rig page shares with the player's page (0.4 to 0.5 s in one piece), and each of its pipelines was
  then compiled on the graphics process's own main thread, which draws every page of the browser: a band's show is
  about a hundred pipelines and 2 MB of shader text, and nothing in the window was drawn for 1 to 5 s (the music
  starts when the show says it is up, so the first of it played over a still picture). Now the show's pipelines are
  made before its first frame, by three's own precompile (`Renderer.compileAsync` by way of each pass, and
  `compileComputeAsync` for the haze's three): the shaders written a few at a time with a frame between, the
  pipelines compiled on the graphics process's other threads; and the build before it takes a breath wherever it has
  had the thread for 40 ms (`src/pace.ts`: the room, the stage's pieces, each player built in a turn of their own,
  the song's waveform read a slice at a time). The "Loading the show" bar is moved by the browser's compositor, so it
  runs on through what blocks are left. The show itself is the same picture (seven frames of the old and the new
  page compared, `scripts/pixdiff.mjs`: six the same to the bit, one with a single pixel of 3.7 million different).
  `&precompile=0` on the rig page is the first frame as it was.

  | song (as picked in the player) | up in, before | now | the page's thread blocked at the longest, before | now | the window still at the longest, before | now | still in all, before | now |
  |---|---|---|---|---|---|---|---|---|
  | Sk8er Boi, the browser's first show | 4.8 s | 3.0 s | 0.46 s | 0.11 s | 4.9 s | 0.2 s | 6.0 s | 0.4 s |
  | Someone Like You | 2.7 s | 2.0 s | 0.24 s | 0.06 s | 0.65 s | 0.2 s | 1.9 s | 0.2 s |
  | Yellow (a library song) | 4.7 s | 2.5 s | 0.40 s | 0.07 s | 2.9 s | 0.2 s | 4.3 s | 0.2 to 0.35 s |
  | Sk8er Boi again | 3.0 s | 2.8 s | 0.42 s | 0.08 s | 1.2 s | 0.2 s | 2.3 s | 0.2 to 0.3 s |

  What is left: a fifth of a second on every load while the graphics process makes the page's WebGPU device (the
  show is a page loaded anew for each song, and each needs its own), and about a tenth at the first frame (the
  bloom's and the output's small pipelines, which the precompile does not reach). A page that is offered no frames
  (the app's pane behind another tab) loads in about the same time: three's precompile rests on a frame between
  slices, and where none comes a timer answers (`framesOrTimer`; 3.7 s for Sk8er Boi against 3.0 s). Not built,
  because the measurements did not ask for them: keeping one page and its device from song to song (the fifth of a
  second, and most of the two to three seconds), and fewer shaders (a band's 65 lighting shaders are 11 shapes that
  differ only in numbers written into them: a colour, a roughness).
- **The melody's stabs are written with the figures** (a solo changes figure by the phrase, the lead's lasers follow
  the kick where it only repeats): the owner, 2026-11-15, "lets lock in figures". From 2026-11-12 until then a button
  beside the seed, and **O**, wrote the same song and seed in turn with the figures, with the line alone or as before
  both, for comparing; it is gone from the player. The two other ways are still a word on the rig page's own URL
  (`&figures=0`: a fast part on one projector, one figure a passage; `&line=0`: every note on its own beam) and in the
  planner (`--no-figures`, `--no-line`). The player keeps the place of a song through a reload or two in a row, and
  opens its stream of server state again where the browser had given it up.
- **The props page and the drum kit rebuilt** (2026-11-19, `/props.html`; in the show since 2026-11-20, `&detail=0`
  the kit as it was; on a branch for the owner's eye). The owner: "lets talk about upgrading the fidelity of the
  stage/props/instruments/band members. i think we focus on the objects first, the goal to make them look more
  realistic and detailed"; then "build the pilot". The stage's objects were boxes, cylinders and rods in one flat
  colour a material, lit matte: a material's roughness and metalness only ever reached the hemisphere's faint fill,
  so no beam put a highlight on chrome, a cymbal or a lacquered shell. The pilot takes one object, the kit, through
  four layers, to be judged before the method goes over the rest:
  - **Shine** ([src/shine.ts](src/shine.ts)): `shinyByBeams`, the show's own light (the cones of the light buffer)
    with a highlight for each lamp a surface stands in (GGX, the lamp a point at the cone's apex), as broad as the
    surface is rough and no narrower than `SHINE.rough`, wider where the surface turns within a pixel (a far rod
    does not crawl), no brighter than `SHINE.peak` (the bloom makes a glint of it, not a flare); a lathed metal
    (`lathe`: a cymbal) rough across its grooves and smooth along them, so its highlight is the two spokes a cymbal
    shows; and the room's glow mirrored faintly (`roomGlow`: the lit lamps' summed power, held to a ceiling), so
    chrome out of every beam is grey and not black. The matte light (`litByBeams`) moved there from src/scene.ts
    unchanged. No shadows then; since 2026-11-20 both take the lamps' shadow maps (see "Real shadows").
  - **Shape** ([src/kit-detail.ts](src/kit-detail.ts), built with [src/prop-geo.ts](src/prop-geo.ts): turned
    profiles, rounded boxes, tubes): shells between triple-flanged hoops, heads with their collars, lugs and tension
    rods, a snare's tube lugs and strainer, the kick between wooden hoops with claws, T-rods, spurs and a port, the
    toms on arms from its post, the floor tom on legs; cymbals as turned profiles on tripod stands with booms, felts
    and wing nuts, the hi-hat's pair on a two-legged stand; footboards hinged at their heels, toe up at rest (the old
    plate sloped the other way under the foot), the beater on a felt head; a throne. The same frame and the same
    `KitModel` as src/kit-model.ts (`poseKit` hands a kit that has one its own `pose`), so the drummer needs no
    change. About 88,000 triangles against the old kit's 3,300, in 37 meshes against its 40 (a mesh a material, the
    moving parts their own); the rods, lugs and wing nuts are
    a `fine` tier a shot that starts further off than `FINE_REACH` (14 m) leaves out (below).
  - **Surface** ([src/prop-textures.ts](src/prop-textures.ts)): pictures painted in code at load, seeded, nothing
    downloaded: the shells' lacquer over grain, coated heads worn at the middle, the kick's front head, the cymbals'
    lathe rings and hammer marks (their metal's colour), the rug.
  - **Grounding and dressing**: a rug under the kit with a soft shadow painted into it under every drum, stand and
    foot (the builder lists them: `shadows`); a mic on a short stand at the kick's port with its cable, a stick bag
    on the floor tom, a set list (lines, no words) and a bottle.

  The page draws either build under the show's own light model with the show's tone map and bloom, at one pixel a
  pixel and without edge smoothing unless asked (as the show draws): plain white lamps or a show's moving coloured
  beams with a follow spot; from around it, the show's close shot of the drummer, the show's wide shot, or up
  close; each layer on a switch (shine, textures, the dressing, the small detail), **O** swapping the two builds.
  `/props.html?object=kit|guitar|bass|amps|keys|piano|stage|pa|booth&piece=new|old&light=plain|show&view=turn|close|wide|near&shine=0&tex=0&dress=0&fine=auto|on|off&spin=1&move=1&freeze=1&aa=1&t=<s>`.

  The owner's look, 2026-11-20: "wow, that drumkit looks SO much better. i think the distance from the small detail by
  distance is a good rule, but we should also make the rule slightly flexible so that if there is a single camera
  angle with zoom in/out, it doesn't pop small details in or out, it's just by the starting distance of the camera
  angle. this shouldn't come up too often, so it shouldn't affect performance much".
  - **The small detail by the shot's start.** A piece's fine tier is decided once a shot, by the camera where the shot
    starts, and held through the shot's own moves: `fineFrom(start, piece)` ([src/prop-geo.ts](src/prop-geo.ts)), the
    start being the camera a cut lands on (`shotCamera`: `Show.camera.shots` is every cut's time, dissolving or not;
    `shotStart` the latest at or before a time; a creep starts no shot; [src/cues.ts](src/cues.ts)). It is a function
    of the time alone, so a seek, an export's frames and both shots of a dissolve agree (the outgoing shot is asked
    for the moment before the cut). A camera picked by hand (the rig page's 1 to 4) is its own start. On the props
    page a view as picked is the shot's start: looking round and zooming inside it change nothing.
  - **In the show** ([src/main.ts](src/main.ts)): the band's drummer plays the rebuilt kit (`BandRig`'s `kit`
    option), on its rug, in the beams' light with their highlights (`roomGlow` each frame after the heads are
    written); the set drawn without players (`&players=0`) has it at rest. `&detail=0`: the stage's objects as they
    were. The rug lies within whatever the kit stands on: a fast song's riser, the band's platform, a still song's
    small one. What a laser stops on is unchanged (the set's solids are the old kit's parts, in the same places).
    `__rig.fineDrawn()` says whether each piece's small detail was drawn in the last frame. In Sk8er Boi's generated show
    the drummer's close shot (bar 99, 6 m off) and the singer's (bar 9, the kit 10 m behind them) draw it; the wide,
    mid, low, side and aerial shots (28 m and more) leave it out.
  - **Its cost** (2026-11-20, the headless bench at 1440p and the finest froxel grid, the same show, seed and bars
    with `&detail=0` and without, in turn, two rounds; RTX 4070 Ti): none that the bench can see. GPU a frame, mean
    of the two rounds, rebuilt against as it was: the drummer's close shot (bars 99-100) 5.50 against 5.51 ms
    (render 2.92 against 2.91), the singer's close shot (bars 9-12) 8.08 against 8.07 (render 3.28 against 3.29), a
    wide shot (bars 52-55) 6.96 against 7.18 (render 1.81 both). The p95s move by up to a millisecond and a half
    between rounds of the same build (a 9.99 for the rebuilt kit and an 8.64 for the old one, each in one round of
    two), more than the builds differ. The CPU's frame is the same (6.2, 9.0 and 7.9 against 6.2, 9.0 and 8.2 ms).

  - **The guitars and the amps** (2026-11-20; the owner: "Yes, guitars and amps";
    [src/set-detail.ts](src/set-detail.ts)), the kit's four layers over the next pieces, on the props page (`object=`
    `guitar`, `bass`, `amps`) and in the show behind the same `&detail=0`:
    - a guitar and a bass: a body cut from an outline with rounded edges (a sunburst painted inside the guitar's own
      outline; the bass black), a scratch plate, pickups, a bridge, knobs; a neck round at its back under a dark
      fretboard, the frets where an equal-tempered scale puts them between the nut and the bridge, their dots, a head
      with its tuners; the strings one clear sheet with their lines painted on it (six wires a pixel apart shimmer;
      a picture of them is filtered). One model for a player's hands (`guitarDetail`, through `BandRig`'s `guitar`
      option) and for its stand in the set drawn without players. Its frame is `guitarModel`'s and its nut is where
      the fretting hand's reach ends (`GUITAR.joint + GUITAR.scale`). That reach was half as long again as a real
      neck (0.62 m past the joint for a guitar, 0.86 for a bass: 91 cm and 119 cm from the nut to the bridge); since
      the people's pilot (below) it is a real one's, 64.8 cm and 86.4 cm, in the show too.
    - the amps: a cabinet in black covering with capped corners, a cloth grille with a speaker's shadow a tile behind
      white piping, handles; a head with its cloth face, a control panel, knobs, a pilot light (a light of its own,
      in the small detail, so a wide shot's blackout stays black) and a strap handle; a combo's chassis on its top; a
      bass combo's and a wedge's steel mesh; a mic on a short stand at a guitar cabinet; a frantic song's walls of
      cabinets. A wedge's profile cut and rounded, mesh on the face it turns to its player, a handle and corners on
      the back the house sees. A side fill on a tripod. The same sizes and places as src/stage.ts draws them
      (`buildSetDetail` reads the same set), so the layout and what a laser stops on are unchanged.
    - a set's pieces are one mesh a material (`Parts` shared), each piece keeping its own small detail and its
      middle: a shot draws the detail of the pieces within reach of where it started.
    - a piece's finish is a table of colours and painted pictures (`PROP_STUFF` in
      [src/prop-materials.ts](src/prop-materials.ts), the painters in [src/prop-textures.ts](src/prop-textures.ts)).
      The owner's idea to keep for later, 2026-11-20: "build different textures/designs for different genres of
      music": another finish is another table.
    - their cost, with the kit (the same bench, Sk8er Boi with and without `&detail=0` in turn, two rounds): the
      render a tenth to two tenths of a millisecond in the close shots (the guitarist's, bars 70-73, 3.83 against
      3.74 ms; the singer's 3.53 against 3.37) and 0.06 in a wide shot (1.89 against 1.83); the whole GPU frame 7.85
      against 7.61, 8.49 against 8.30 and 6.94 against 6.90 ms.

  - **The rest** (2026-11-20; the owner: "sounds good so far, lets go ahead and build the rest!";
    [src/set-pieces.ts](src/set-pieces.ts)): every kind of the set but the kit is rebuilt now (`DETAIL_KINDS`), on the
    props page (`object=` `keys`, `piano`, `stage`, `pa`, `booth`) and in the show behind `&detail=0`:
    - the decks (the band's platform, a riser, the booth's): black-painted boards with their seams and scuffs, an
      aluminium edge, a pleated skirt, a cross of tape at each player's mark on them;
    - a keyboard on an X stand: its keys a bed carrying their picture (the gaps and the black keys painted: what a
      far shot reads) with the black keys standing on it up close, a panel with knobs and a small lit display,
      wheels; a synth a second one on arms over the first. The hands' places are performer.ts KEYS': the keys are
      where they were (76 of them over the old strip's 1.12 m, so a key is a real key's width);
    - the grand: a hollow rim cut from its outline, the gold frame and the strings inside it under a lid open toward
      the house on its prop, 88 keys with the red felt behind them, a music desk, legs on brass casters, the pedals,
      a bench;
    - a mic stand (a cast base, a clutch) and a boom (a tripod, an arm with its counterweight), the mic a tapered
      handle and a ball of steel mesh. The singer's own stand and mic are handed to the band (`BandRig`'s `stand`
      and `mic` options: `standDetail`, `micDetail`), tipped and carried as before;
    - a stool; the flown PA (boxes narrower toward their backs with mesh faces, hung in the same curve from a frame
      on two hoists) and the subs;
    - the DJ's booth: the table with its dark face (the LED screen is still booth-screen.ts's, drawn over it), two
      players with platters inside booth-decks.ts's rings of LEDs and small lit screens, a mixer with knobs and
      faders round its meters, a laptop, headphones.
    - the whole set's cost (the same bench, each song's show with and without `&detail=0` in turn, two rounds;
      GPU a frame, mean, rebuilt against as it was): Sk8er Boi's singer's close shot 7.75 against 8.11 ms (the
      render 2.88 against 3.32: less with the whole set rebuilt, in both rounds; why is not established, the order
      the pieces are drawn in is the likely reason), its wide shot 7.03 against 6.95 (render 1.82 against 1.78),
      Someone Like You's pianist's close shot 8.45 against 8.38 (render 3.12 against 3.05), Sandstorm's DJ's close
      shot 5.06 against 4.99 (render 1.89 against 1.84; its two bars too short for the card's clock to settle).
      The pianist's shot has a p95 of 13.5 ms either way (13.46 and 13.51): the two bars benched hold its cut's
      dissolve, which draws two shots a frame; it was there before these objects.

  - **Edge smoothing on** (2026-11-20; the owner, of the props page's switch: "we definitely want edge smoothing on
    by default if we can afford it, it looks WAY better"): the show's renderer is made with four samples a pixel
    (three's passes take the renderer's, so the scene's pass and the lasers' are both smoothed; the haze's composite
    and the lasers' hiding behind the scene read the same depth as before). `&aa=0` is without it, and so is
    `&post=off` (the signed-off look) unless `aa=1` asks. Its cost by the headless bench (1440p, the finest grid, on
    against off in turn, two rounds; GPU a frame, mean): Sk8er Boi's singer's close shot 7.92 against 7.77 ms
    (render 3.22 against 2.95), its wide shot 7.39 against 6.86 (2.37 against 1.75), Children's bars 99-106 6.85
    against 6.14 (2.27 against 1.68): three to seven tenths of a millisecond, the worst p95 of the six rows 9.4 ms.
    The bench's older records were taken without it. The props page and the band page have it on too.
  - **The band page on the rebuilt objects** (2026-11-20; the owner: "lets make sure that the band view spike uses
    the new instruments before we move on to building the new looks"): `/band.html` draws what the show draws, the
    rebuilt set and the band's kit, guitars, stand and mic, in the show's own light model under plain white lamps
    ([src/page-stage.ts](src/page-stage.ts): `STAGE_LAMPS`, the band's materials in the beams as scene.ts has them,
    the show's tone map and bloom, the smoothing), where it had three's own lights and the old pieces. A view as
    picked is a shot's start for the small detail. "Flash the drums" is a light of each head's own over the lamps'.
    `&detail=0`: the objects as they were; `&aa=0`: without the smoothing.

  Not done: cables on the deck; real
  shadows; the drummer spike page, which still draws the old kit; the room itself (the trusses, the moving heads,
  the LED wall's frame). Tests:
  [src/set-detail.test.ts](src/set-detail.test.ts) (the guitar the hands are posed to; every piece in its old box; one
  mesh a material; the band holds what it is handed, its singer's stand and mic too; a keyboard's black keys; the
  tape at the marks; the whole of three songs' stages rebuilt),
  [src/kit-detail.test.ts](src/kit-detail.test.ts) (the same kit to the drummer, on the floor and its rug, the tiers,
  the posing), [src/shine.test.ts](src/shine.test.ts) (the room's glow), [src/cues.test.ts](src/cues.test.ts) (a
  shot's start; the detail held out through a push-in and in through a pull-back, where the distance alone would have
  popped it twice), [src/band-rig.test.ts](src/band-rig.test.ts) (the band plays the kit it is handed; the rug on
  every stage).
- **The players rebuilt** (2026-11-20: a pilot of the guitarist and the bassist on `/band.html`, then, on the owner's
  "Yes, build the rest", every player, in the show; `&people=0`: the players as they were, on the rig page and the
  band page; the player's compare button is theirs). The owner, of what to build: "simple
  faces, but lets make sure that they look good and stylized and not just simple because we're limited. sounds good
  with neutral wardrobe for now, but we'll definitely want to do more later. for body types, if we can make it look
  good, then lets go for it. for example for a female character, we wouldn't just want like, circles tacked on for
  breasts ... and leave the crowd alone". The same poses drive it (performer.ts: where the joints are); what is new
  is the body they move.
  - **The body** ([src/figure-detail.ts](src/figure-detail.ts)): one skin on a skeleton of 21 bones in place of
    capsules between joints. It is built once at a standing rest, in rings from the hips to the collar and along
    each limb, each point carried by one bone or two, so an elbow and a knee bend smoothly and the torso turns
    between the hips and the shoulders. A bone's frame is the frame of the bone it hangs from, swung the least way
    onto where the pose puts it (no limb twists against its neighbour), and stretched to the pose's own length. The
    shoulder's top is the chest's, so a raised arm carries no ball round with it. Hands: a palm, four curled fingers
    and a thumb, turned to what they hold (round a guitar's neck from under it, over the strings). A right hand is a
    left hand's mirror: the first cut built two left hands, so the strumming hand's thumb was on the bridge's side
    (the owner: "the bassist and guitarist's right hands are backwards?"). A closed hand's thumb lies in along its
    first finger.
  - **The clothes**: a neutral wardrobe, as a table for another kind of music to replace
    ([src/person-materials.ts](src/person-materials.ts) `PEOPLE`): a T-shirt in the role's colour tucked in at a
    belt (a hem hanging over the hips went through the jeans as the hips moved), jeans, boots; a strap from the
    guitar over the left shoulder and round the back.
  - **The head** ([src/head-detail.ts](src/head-detail.ts)). The first cut was shapes stuck on a ball, and read as
    just that. The head is now one surface cut from an outline (its width, front and back at each height), and the
    face is in that surface: the brow's ridge, the eyes' sockets, the nose from its bridge to its tip, the cheeks,
    the lips and the chin are its own rises and hollows, so the light draws them. On it: eyes set in the sockets (a
    white, a dark glossy iris, a lash line) between an upper lid and a lower, brows along the ridge, lips a shade
    off the skin, and a mouth that is the line between them, its lower edge the jaw's, so it opens as the jaw drops
    on a sung note. More head and a shorter jaw than life (`HEAD_SCALE` 1.13), as a drawn figure has.
  - **The faces, after the owner's first look** ("okay, not bad. definitely much better. the faces are a little
    'crash test dummy' or 'money for nothing' though. not sure what direction to go in to fix it"). What read so,
    and what was done about each:
    - a face narrow in front with long flat cheeks (an ellipse's ring comes to a prow): the head's rings are
      squarer through the face, so it has a broad front that turns at the cheekbones, and rounder at the chin;
    - the mesh's own facets along the cheek and the jaw: the head's columns are close on round to behind the ear;
    - small eyes in a lot of plain skin: the eyes are a quarter taller, wider and more open, each a coloured iris
      (five colours, the browns likeliest; a darker skin's are brown), a pupil and a light in it, built as layers
      on the eye's one ball (its lids the ball's own top and bottom, cut straight across, and a lash line on the
      upper one's edge: lids as shapes of their own crossed the ball wherever they happened to);
    - one flat colour: the skin is painted point by point (`paint`: shade over the eyes under the brow, under the
      nose, the lower lip and the jaw; warmth on the cheeks, the nose's tip and the ears), and the light wraps
      round skin a little past where it turns from a lamp ([src/shine.ts](src/shine.ts) `soft`), so its shaded
      side begins gently;
    - a blank look: the mouth's ends turn up further, the brows are lighter.
    The other way to go, not taken: further from life (a larger head still, eyes a third of the face).
    The owner's second look: "i think the faces are better, but the eyebrows make them look perpetually shocked".
    That cut had raised the brows and arched them (a woman's most): on a man, from the upper lid to the brow was
    21 mm over an eye 17 mm open. They lie close over the eyes now and nearly level (`FEATURES.brow`: 13 mm from
    the lid on a man and 15 mm on a woman, the middle 2 to 3 mm over the inner end, the outer end down a little),
    and a test holds them there.
  - **The hair**: a body with an edge. It starts at a hairline (a curve round the head by its style), its first
    row under the skin, and stands off the skull by its thickness. Short hair is swept to a side and combed in
    shallow grooves; long hair is parted, and goes on from the cap's edge down the back in seven locks that end
    each at its own length (the cap and the curtain share their points and their normals where they meet: one
    surface); a tail is a cap pulled back, a band and the tail. Long hair and a tail hang from two bones that swing.
  - **A woman's build**: narrower through the waist, the shoulders' line and the neck, wider at the hips; her chest
    is the shirt's one drape, fullest in the middle and falling away to each side (a test holds it to one rise); a
    narrower jaw and chin, a softer brow, a smaller nose, fuller and redder lips, larger eyes under thinner, higher
    brows. A singer's build is their voice's, the rest of the band's a draw (three in ten). A player's skin and hair
    are drawn from the show's seed (six tones each, dark hair likelier), after everything a character had before:
    all 6,300 characters checked (300 seeds, seven roles, three voices) kept their earlier draws.
  - **The guitars' necks** are a real instrument's now: 64.8 cm from the nut to the bridge on a guitar and 86.4 cm
    on a bass, where they were 91 cm and 119 cm (the rebuilt guitars had shown it up). The owner: "we should make
    sure that it's correct in everything, both real movement and animation". It is one number
    ([src/stage.ts](src/stage.ts) `NECK_LENGTH`, 0.353 and 0.534 from the body's joint to the nut) and everything
    takes it: the guitar in a player's hands, rebuilt and as it was; the guitar on its stand, rebuilt and as it was
    (the old one had 0.62 and 0.86 written in, and was the one place still long); the frets drawn on the neck; and
    where the fretting hand goes (`GUITAR.scale` is that number). In the show as on the pages. The hand's moves are
    kept as shares of the neck: it changes place for the same notes as before, and travels 57 % as far for each
    on a guitar (62 % on a bass), at the same 1.4 m a second at the most, between a guitar's first fret and its ninth; its arm is bent as a
    player's is. The highest it goes is 9 cm from the joint, by the body's cutaway.
  - **The rest of the band** (the owner, of the pilot's second cut: "Yes, build the rest"). A player's look is
    their role's (`personLook`): what the hands are made for, a strap, sticks.
    - *The singer*: a hand within reach of the mic closes round it, the mic through the fist's middle, the thumb's
      side toward its head; the forearm ends at the wrist that puts it there. The mouth opens on a sung note (the
      jaw 0.24 rad at the most), for any player who sings.
    - *The drummer*: the sticks lie through the fists as a matched grip has them (across under the palm, out on the
      thumb's side, the wrist turned out, the palm down), drawn from 5 cm behind the hand to the tip. The kit is
      built round a tall drummer: from the seat to the neck is 0.8 m, half as long again as a standing player's
      spine. Stretched whole, the shirt was a tall drummer's from collar to belt; now each half of the body is
      stretched 1.2 at the most, the chest hung from the neck and the hips left at the hips, and the waist between
      takes up the rest. The drummer's pose gives no face: the head looks the way the neck carries it, so it nods.
    - *Keys, a piano, a synth, a DJ's decks*: flat hands, the palm down and the fingers on from the forearm and a
      little down; a hand raised over the head is as the arm brings it.
    - *The shoulders*: bound to the chest alone, the sleeves' tops stood up beside the shirt as pads wherever the
      chest leaned or the arms' joints were not where the chest's rest had them (a singer leaning in, the drummer).
      Each shoulder has a bone of its own now, turned as the chest is and placed at the arm's joint; the shirt's
      shoulder ends and the sleeves' tops go with it, and the shirt's shoulder line runs out over the top of the
      arm (`YOKE`), the sleeve coming out from under it.
    - *The hair's swing* is by the song's time (`Figure.draw(pose, t)`), so a show drawn frame by frame for a video
      swings as a played one; a seek hangs it straight again, a paused show leaves it be.
    - *The eyes' whites* give back a little over a third of their colour: they lie in a socket under a lid and nothing here casts a
      shadow, so in a follow spot they were the brightest thing on the stage.
    - *The band's materials are shared* where two players have the same (one map handed to every player's call).
  - **The fingers** (the owner, 2026-11-20, of what was left: "lets do the fingers and real shadows"). A hand was a
    block with its fingers set at one bend for good. Each finger has two bones of its own now (forty-one bones a
    player), a palm that narrows to the wrist, and fingers round and whole across their joints; a right hand is the
    left's mirror. The part moves them ([src/performer.ts](src/performer.ts) `FINGERS`, in the pose as `fingers`):
    - *a fretting hand*: its fingers over the strings, the ones on the notes down. A note's finger is where its
      fret lies in the hand's span (the first finger toward the nut, the little finger toward the body), down just
      before the note and up after it; a hand with nothing to play lets them rest.
    - *a bass's right hand*: its first two fingers pluck in turn, the others curled, the thumb at rest; a
      guitarist's is closed on the pick.
    - *keys, a piano, a synth*: the fingers over the keys, each note's finger down while it sounds: two semitones a
      finger from the hand's own place, the thumbs toward each other, every note of a chord its own finger.
    - *a DJ*: flat on the decks, a fist as a hand goes up over the shoulders.
    - *a grip* closes the fingers whatever the part says (round a mic, round a stick), and a hand the part says
      nothing of is as its role holds it.
  - **In the show** ([src/main.ts](src/main.ts): the band is handed `personLook`'s figures in the beams' own light,
    the drummer too). The player's compare button is "Players: as they were" (`&people=0`); the objects' is still
    `&detail=0` on the rig page.
  - **Its size and its cost**: 23,900 to 27,400 triangles a player. By the headless bench (1440p, the finest grid,
    rebuilt against `people=0` in turn, two rounds; GPU a frame, mean): Sk8er Boi's singer's close shot 8.09 against 8.01 ms (render 3.17 against 3.26), its wide shot 7.47 against 7.58 ms (render 2.35 against 2.39), Sandstorm's DJ's 5.09 against 5.09 ms (render 2.04 against 2.10); and, measured before the cloth's change below, Sk8er Boi's drummer's close shot 5.58 against 5.68 ms (render 3.01 against 3.01), its guitarist's 7.30 against 7.31 ms (render 3.43 against 3.45), Someone Like You's pianist's 8.66 against 8.57 ms (render 3.30 against 3.28) (its p95 of 14 to 16 ms either way is the cut's dissolve, which draws two shots a frame): -0.11 to +0.09 ms a frame, which is the bench's own spread from one run to the next. The first runs had found one cost: the mean the same, but the slowest frames of the singer's close shot slower (p95 10.4 and 10.0 ms against 8.7 and 8.6). The likely cause: a shirt and jeans were drawn with the highlight's sums (src/shine.ts: a dozen a lamp a pixel) for a highlight cloth does not show; a surface as rough as cloth takes the matte light alone now (`plain`), and the same shot's p95 is 8.8 and 8.5 ms against 9.4 and 8.8.
  - `/band.html?...&people=0` (as they were), `&hair=short|long|tied` and `&fem=1|0` (every rebuilt player that
    hair and that build, to judge a look). Not done: a small-detail tier
    for the players (every one is drawn whole at any distance); more hairstyles: built since ("More hairstyles" below). Tests: [src/figure-detail.test.ts](src/figure-detail.test.ts) (the
    skin where it was built at its rest; the bones on the pose's joints, stretched and untwisted; a right hand a
    left's mirror; the jaw and the mouth; the face in the head's surface and its broad front; the skin's paint and
    an eye's parts; the hair's edge, body and bones, and its one surface; a woman's build and the one drape; the
    strap; a character's tones; a look by the role; the mic's grip; the sticks, the drummer's seat and nod; flat
    hands; the shoulders through a lean; the hair by the song's time; the band's shared materials; the fingers'
    bones, their bind and a grip over the pose), [src/performer.test.ts](src/performer.test.ts) (what a part's
    notes do with the fingers), [src/band-rig.test.ts](src/band-rig.test.ts) (the band
    stands the figures it is handed, the drummer's too, and draws them at the song's time), [src/set-detail.test.ts](src/set-detail.test.ts) (a real neck's length, the
    one number, the stood guitars as they were on it too). Seventy-six deliberate breaks of this code, over its five cuts, each
    turned one of them red (a seventy-seventh changed nothing: a key's finger is let go by two checks, either enough). The cloth's matte path is likewise the shader's: checked by eye and by the bench. The light's wrap round skin is not tested by number: it is a shader's, judged by eye.
- **The crowd in colour, people in its near rows** (2026-11-20, a trial; the owner, of "I'd vary heights,
  builds and shirt colours across the whole crowd, and give only the rows nearest the camera better figures,
  measured to stay inside the frame budget": "i think we can try this out"; **kept**: the owner on the sheets
  below, 2026-11-21, asked whether to keep the trial as built: "Keep it"; [src/crowd-look.ts](src/crowd-look.ts);
  **`?variety=0`** the grey crowd of far figures it was, `?person=0` the colours without the near rows' figure).
  - **Every figure its own colours** (`dressFigures`): a shirt, trousers, skin and hair, and a haircut (shaved for
    one in twenty, long for a third, short for the rest). The shirt's hue goes with how light the figure's clothes
    already were: half the dark ones black or charcoal and the rest navy, maroon, bottle green, purple, brown,
    petrol; the mid ones the colours a crowd wears; the light ones mostly white. Trousers are black and denims,
    a few khaki. Skin is the band's six tones. Hair is black and browns, or for the fair blond, ginger, grey, and
    a few dyed. Six in ten are bare-armed (skin below a short sleeve), the rest in long sleeves.
  - **The crowd gives back the light it did.** Each colour is at the level its grey was (a shirt at its clothes',
    hair at its hair's, skin on average at the bare arms'), and a hue keeps only part of itself (`LOOK.vivid`:
    shirts 0.6, hair 0.35), so the shirts as a whole give back what the clothes did in white light and within a
    tenth of it in a red, a green or a blue one; hair is warmer than its grey was (a sixth more of a red light, a
    seventh less of a blue). In a blackout the crowd is as black as it was. Hair and skin in more of their hue
    were orange under the show's light in the captures, and were turned down before the owner saw them.
  - **A stream of its own.** The looks are drawn after the crowd is placed, from their own stream: where each
    figure stands, how it is built and how it moves are the crowd the owner judged, to the last figure, and a
    look is the same whether the crowd raises its arms or not (`?arms=0`).
  - **Heights and builds are as they were**: 1.51 to 1.91 m and a seventh either way in width were varied
    already, and the beams' stop is solved on those frames. What was missing was colour and silhouette.
  - **The far figure** (every figure beyond 9 m of the camera) is the shape it was: the trousers end and the shirt
    begins on a line at the hips, the front of its head is its face, and the back of its shoulders is its hair
    where its hair is long.
  - **The near rows' figure** (`personGeometry`; within 9 m of a camera, about 550 figures from the low camera) is
    a person where the far figure is a pawn: two legs in shoes, a trunk with a waist and shoulders, a neck, arms
    hanging at its sides in short sleeves, a head with a nose, ears and eyes, its hair a shell on the head, long
    hair down the back for those who have it. An arm at the side goes exactly when the arms' mesh raises it on a
    drop; a raised arm has its short sleeve. 1,018 triangles (the far figure 136).
  - **A beam stops where it did.** The stop is solved on the far figure's three surfaces (src/crowd.ts
    `figuresHit`), unchanged. The person stands inside that shape to a few centimetres (its legs and trunk inside
    it, its arms and hands up to 4 cm outside, its toes 7): a landing's light is 12 cm wide.
  - **Where it shows** (`spike/crowd-before-after.png`, `spike/crowd-in-the-crowd.png`,
    `spike/crowd-lit.png` with the room's light turned up twelve times to see what is there): from the low and
    crowd cameras the near rows are people from behind, and the house a sea of heads in colour where light lands
    on it; from the band's cameras the rows at the barrier; from the stage the house's faces. From the wide and
    aerial cameras the crowd is as dark as it was.
  - **Not done**: no figure differs in build from the rest beyond its frame's width and height; one haircut each
    of short and long; nobody wears a hat, a jacket or a skirt; the raised arms are the tubes they were; the far
    figure has no arms at its sides, so a figure changes shape as a camera comes within 9 m of it.
  - **Cost**: by the bench (1440p, GPU a frame): from the low camera 8.07 ms against 7.27 in a chorus and 7.48 against 6.83 in a drop with hands up, from the crowd camera 8.25 against 7.64, from a band camera 6.72 against 6.57, nothing measurable from the stage (no figure within 9 m of it). The budget is 12 to 13 ms. All of it is the near rows' figure: the colours alone measured nothing. A quarter fewer triangles did not move it; drawing its parts what covers first took a fifth off (legs first it was a millisecond).
  - **Tests**: [src/crowd-look.test.ts](src/crowd-look.test.ts) (the looks from their own stream, the grey crowd
    under them; each colour at its grey's level, the crowd's light in four lights; the wardrobe's shares; the far
    figure's surface as it was with what each vertex is made of; the person: its parts, its size, inside the far
    figure's shape, every face out, the order its parts are drawn in; the hair's shell and the head never showing
    through it; the scene's rules as the functions' twins). 141 deliberate breaks each turned one red.
- **The hall is a club** (2026-11-20; the owner, of seats or stands for the hall: "i'm thinking a big club venue
  so we don't have to have the arena seating and stuff on the sides? but we should still block out a reasonable
  club layout so it shows in other shots. black/dark walls that are only slightly reflective, etc.";
  [src/hall.ts](src/hall.ts) `CLUB`; **`?club=0`** the shed the hall was).
  - **What is the shed's still**: the roof, its girders and the steel the rig hangs from, the hoists, the legs'
    feet, the ducts, the columns, the doors and their signs, the drape behind the stage. The box is the same size:
    the rig, the cameras and the crowd's floor do not move.
  - **What is a club's**: the walls are black with a little gloss (no concrete dado, no rails); a **balcony** runs
    round the two sides and the back a storey up (its deck 3.25 m over the floor, 4.3 m deep at the sides, 3.2 m
    at the back), a slab on brackets from the wall's columns with a solid front, a rail on it and a row of small
    warm lights along its face; rows of **acoustic panels** on the walls over it; a **bar** under each side's
    balcony between two of that wall's doors (a counter with a lit lip, a back bar whose shelves of bottles stand
    before a dim amber light); a **mix position** against the back wall between its doors (a low riser, two desks,
    a rail); a **barrier** across the floor a step before the crowd's first row, the pit between it and the stage.
    The catwalk at 10 m is gone.
  - **Slightly reflective**: a glossy part (`gloss` a vertex: the walls 0.35, the balcony's front and a bar's top
    1, a cloth panel hardly) takes a sheen of each lamp that reaches its wall
    ([src/room-light.ts](src/room-light.ts) `litByReach`, `sheenOf`): tight about the mirror's way, a twenty-fifth
    of the lamp's light head on and nearly all of it at a glance, under a ceiling. Black paint does this: nothing
    is mirrored but the lamps.
  - **Where it shows** (`spike/club-c.png` as the show lights it, `spike/club-lit.png` with the room's light turned
    up twelve times to see what is there, `spike/club-184.png` beside the shed): the side camera now stands on the
    left balcony, an eye's height over its deck behind the front, the far balcony and its lights across the hall;
    the reverse shot has the barrier before the crowd, the back balcony's line of lights and the bars' glow at
    both sides; a band shot has the barrier at the crowd's edge; the aerial and the wide shots have the balconies'
    lights running down the sides. From the wide, low and crowd cameras the hall is as dark as it was: the walls
    there are out of the frame or out of the light.
  - **What glows is dim and small** (the bars' light, the desks', the balcony's small lights: under 40 m2 in a hall
    of 2,750): a blackout is still a blackout. The first cut of the small lights (5 cm, half as bright) was lost
    at thirty metres.
  - **Kept clear**: the six rested lasers on the side walls stand on the balcony's deck (which is why it is at
    3.25 m and not 3.4); no fixture and no camera is inside or against any part; nothing of the club is below head
    height on the crowd's floor (a bar's counter is 0.3 m outside it, the mix position behind it).
  - **Venue life** (2026-12-07; the brainstorm's sketch, 2026-11-28; the owner, asked how full the balcony and
    whether the lighting operator should play the show: "Packed", "Plays the show"):
    - **The balcony's crowd** ([src/crowd.ts](src/crowd.ts) `placeBalcony`, `BALCONY`; rig.ts `CROWD.balcony`):
      424 more people on its deck, three deep along the rail all the way round (a figure every 0.58 m at the rail,
      then 0.62 and 0.66 with gaps) and a looser scatter behind, keener at the rail; the floor's figures, colours,
      arms, phones and moves on the same beat (the same shaders: the scene draws a crowd per floor). A camera that
      stands up there (the side and the corners) keeps a platform: nobody within 1.6 m, nor within 5 m before it in
      its view (the first cut had the corner camera's lower third behind heads). The beams stop on them as on the
      floor's (the 1 mm march), a landing in the crowd. The floor's crowd is as it was, figure for figure. Only where
      the page builds the club (`?club=0` and `?hall=0`: none).
    - **The stairs** (hall.ts `CLUB.balcony.stair`): a solid flight each side from the floor up to the balcony's
      stage end (19 steps of 17 cm, 30 cm deep), 0.6 m off the wall to clear its columns, up through an opening in
      the balcony's end; a handrail on posts on the room's side. Its landing is kept clear of the balcony's crowd.
    - **The staff and the regulars** ([src/staff.ts](src/staff.ts)): two bartenders behind each bar walking its
      length between stops (hands on the counter, now and then turned to the shelves), regulars at each counter in
      the floor crowd's gaps (a forearm on the counter, a drink now and then, some half turned to the stage), the
      sound engineer and the lighting operator on the mix position's riser (its desks moved 20 cm forward and made
      55 cm deep to leave them room), security in black along the barrier facing the crowd and scanning it (between
      the laser bar's heads: see below), a tech in each wing; each nodding with the room as its role does. Puppets as the band's players are (limbs between
      joints, each arm by its own reach), every limb of every one of them one instanced mesh and every joint
      another (two draws for 20 people: 4 bartenders, 6 regulars, the 2 at the desk, 6 security, 2 techs), lit as the crowd is with the bar's amber or the desk's cool about them.
    - **The operator plays the show**: a press on a button with the lights' big flashes (a moment a tenth of the
      rig's pairs accent at once: every beat of Sandstorm's drops, none in a ballad), one hand then the other,
      lifting just before and down on it; on a drop (a crowd cue landing the room at full at once) both hands up and
      slammed down on it, then a fist in the air for a second and a half (`PLAY`; main.ts `staffCues` from the show's
      accents and the sheet's crowd cues).
    - **Cost** (the free camera's bench, 81 places, 1440p, Sandstorm's climax, against the crowd's energy's run of
      2026-12-06): the median place 0.54 ms more (looking back at the crowd 0.70, at the stage 0.33), the worst p95
      13.86 against 13.56 (11 m up over the crowd's front, looking back). The worst single place's jump (+2.5 ms, from
      over the stage looking back) is run-to-run noise: benched in turn with `?balcony=0` (nobody on the balcony),
      `?staff=0` (the club without its people), both, and all of it twice, the four costliest places moved by less
      between the settings than between the two runs of the same one (up to 2.6 ms). Under the 16 ms line.
    - **Switches**: `?balcony=0` nobody on the balcony, `?staff=0` none of the club's people.
    - **Seen**: `spike/venue-preview.mp4` (Sandstorm's first drop from the reverse camera, the operator at the desk,
      the bar from over the floor, security in the pit), `spike/balcony2-corner.png`, `spike/balcony-reverse.png`, `spike/staff-sheet.png`,
      `spike/staff2-sheet.png` (the operator before, on and after a drop), `spike/stairs-sheet.png` (the room's light
      turned up six times).
    - **What the beams stop on** (the owner, 2026-12-07, of the two things left: "lets fix those couple of issues"):
      the balcony's slabs and fronts and the stairs' flights (hall.ts `hallSolids`: the boxes buildHall made, a
      front's 5 cm rail a rod the beams pass, as a stand's on the stage) and the club's people (staff.ts
      `staffBodies`: torso, head, arms and legs as capsules on the limbs drawn, posed every frame; band-solids.ts
      `Bodies`, a box round each one so a beam skips those it misses); rig.ts `VENUE`, set by the page, `?clip=0`
      lets them through as it does the band's. A beam on the balcony gets its dot and nothing else (HitBuffer
      `marks`): in the crowd's loop over the landings, Sandstorm's top lasers sweeping the back balcony's front (56
      beams on it at 70 s) cost a camera low in the crowd 6 ms of GPU. A beam on a person lands as on the crowd.
      Over a song: Sandstorm 555 beam-samples (every half second) end on the balcony, Becoming Insane 2001, Children
      1687, Someone Like You 517, the most from the top lasers; a few dozen on the people (the desk's two from the
      top lasers aimed at the back, a guard or a tech now and then). No lit beam in seven songs ends within half a
      metre of its lens.
    - **Security moved to the barrier**: the laser bar stands on the floor under the stage's lip, 0.3 m up, and the
      guards stood 1.3 m before it, two right before its heads (x -4.82 against a head at -4.80): with the people
      stopping beams, half the bar's lit beams in Sandstorm ended on them. Now 0.45 m off the barrier and each moved
      to the middle of the gap between two of the bar's heads where it stood within 1.4 m of one (staff.ts
      `SECURITY`, from the fixtures the page passes): none of the bar's beams end on them in Sandstorm or Children,
      77 samples in Becoming Insane (its widest fans) where there were 637.
    - **Its cost** (the free camera's bench, Sandstorm at 70.08 s, the venue's stops on and off): the median place
      0.01 ms more, the worst p95 12.46 against 11.37 (a single place, a camera 11 m up at the back). The beams'
      CPU: 0.5 microseconds more a beam (some 80 to 200 lit a frame).
    - **Seen**: `spike/venuehits-back-before-after.png` (Sandstorm at 70 s from over the crowd looking back: the top
      lasers through the back balcony's front out of sight, then ending on it, a dot each),
      `spike/venue-guards-barrier.png`.
  - **Not done**: the bars, the mix position and the barrier stop no beam (none is aimed at them); a landing on the
    balcony lights nobody near it (a dot only).
  - **Cost**: nothing measurable but from the reverse camera (1440p, the headless bench, the club and the shed in turn, one round on Sk8er Boi): the wide shot 8.23 ms of GPU and 8.16, the singer's close shot 8.67 and 8.88, the side camera's view 7.68 and 7.62, the reverse camera's, where the club fills the frame, 8.46 and 8.11. The hall is 14,300 triangles where the shed was 10,800.
  - **Tests**: [src/hall.test.ts](src/hall.test.ts) (the shed as it was, `club` false, by the tests it had; the
    club laid out round the stage and the crowd; the balcony, its fronts, rails, brackets and lights; the walls'
    paint, gloss and panels, the doors clear; the bars between the doors, off the crowd's floor; the mix position
    and the barrier; every fixture and camera clear, the side camera on the balcony; the mesh's albedo, gloss and
    surfaces, what glows; the sheen and the scene's material). Sixty-nine deliberate breaks each turned one red.
- **The concert-film picture: the filmed look and the big screens** (2026-12-08; the owner's list of 2026-12-03, "the
  filmed look" and "big screens with the live camera", grouped as the concert-film picture on 2026-12-04; 2026-12-08,
  shown what was left: "yeah, lets do those, and the film look should be subtle, and all the looks should match the
  music style. perhaps a small pool of options for each genre that is selected by the seed?"):
  - **The filmed look** ([src/film.ts](src/film.ts), drawn by [src/film-nodes.ts](src/film-nodes.ts)): the picture as
    a camera shoots it. Ghosts (soft tinted blobs of the brightest light on the line through the picture's middle, and
    a halo's arc), streaks (a hot source drawn out sideways: summed across sixteen-pixel runs, then smeared along the
    row, two small passes), dirt on the front glass (dust, smudges and a hair, the seed's own, lit by the glow round
    it), halation (the bloom again in the look's tint), grain (24 frames of it a second, most in the middle tones, its
    size in pixels at 1440 lines), soft corners, and the operator's hands: the show's own shots turned by a slow wander
    (three sines an axis, under 0.7 Hz; a long lens all of the look's, the wide shot from the house about a third;
    never the free camera or a camera from the menu). The lens's light goes in before the tone map (it is light, each
    shot its own); the grain and the corners after, over a dissolve's mix, the outgoing shot drawn without them. Only
    what is over a cut-off of the bloom makes ghosts and streaks (0.2 and 0.3: a truss's lenses reach about 0.3 to
    0.6, the blinders into the lens many times that), so an ordinary frame shows a trace and a blinder hit a clear one.
  - **Seven looks, a pool for each kind of music, the seed picking** (`FAMILY_FILMS`, its own draw: the look does not
    follow the finish): broadcast (the arena's own cameras: the least of everything), anamorphic (long blue lines off
    the hot sources, teal and amber ghosts), sixteen (coarser, warmer grain, a warm glow round the highlights, a dustier
    lens, in the hand), handheld (a camera on a shoulder), grit (metal's: grain you can see, a dirty lens, hard white
    lines, a red edge), glow (a dream's rose glow), gloss (a music video's warm lines, almost no grain). Metal grit,
    handheld or broadcast; the electric family anamorphic, broadcast or gloss; a dark folk-rock song sixteen, handheld
    or anamorphic; a warm ballad sixteen, glow or broadcast; a dream glow, anamorphic or sixteen; hip-hop gloss,
    anamorphic or broadcast; disco and dance gloss, glow or anamorphic; a rock song in those last two families shot as
    a rock show. A song with no tags gets broadcast. None of them tints the picture.
  - **The side screens** ([src/screens.ts](src/screens.ts), drawn by [src/screen-nodes.ts](src/screen-nodes.ts)): a 16:9
    screen 6.4 m across each side of the stage, hung on two rods from the steel, 20.2 m out (clear of the PA's boxes at
    16.2), 5 m up, turned 20 degrees to the room, in a black frame; every stage, where there is a hall. The lasers stop
    on their frames (as on the balcony: `?clip=0` lets them through).
  - **The feed**: a camera of its own, drawn 512 x 288 every other frame into the one of two targets the screens are not
    showing (a screen the camera sees shows the frame before), the crowd and the club's people left out of it (it
    looks at the stage), lasers in, no haze. It cuts on the bars (two-bar takes where a bar is 2.4 s or longer, else
    four) to what the music does (`feedTakes`): the sheet's leads (the camera's close shots and the solos), else the
    voice while it sounds through a third of the take, else the busiest player (two notes a bar; the drummer seven, a
    fill and not a beat), else the band (band-left, pit, band-right in turn); never three takes alike in a row but a
    lead's. A push in of 8 % through each take and an operator's hands. Sk8er Boi: the guitarist on the intro, the singer
    through the verses with a band shot every third take, the guitarist into the solo.
  - **The wall takes the feed** (`wallSpans`): through each solo and the second half of each sung chorus, a quarter of
    the song at most (kept from the end back: the last chorus first), crossfading over 0.8 s; in a 16:9 window in its
    middle at its own LEDs, the programme dimmed either side. A DJ's song (nobody sings, nobody solos) keeps its
    programmes.
  - **The screens' looks, by the kind of music and the seed** (`FAMILY_SCREENS`): the shot's own colour, black and
    white, duotone (the show's two most named colours across the greys), or tint (the grey in the show's key colour);
    the feed exposed as a camera's picture (three times, a soft shoulder), through the LEDs' dots and rows. Metal and
    dark folk-rock mostly black and white, the electric family duotone, a warm ballad in colour, a dream tinted.
  - **Their light** (the owner, 2026-12-09, of the screens: "they look pretty good, though lets fix that they don't
    emit light. we could do is simple where we take the average brightness of the screen and just emit a little light
    based on that, rather than worrying about the LEDs"): the feed in its look drawn 64 x 4 and read back about ten
    times a second (`ScreenMeter`: a frame or two late, eased), its mean lighting the room from a soft light of each
    screen's own a metre before its face (room-light.ts: two slots after the twelve cells, so it falls round the screen
    and not across a cell's sixteen metres; `screenGlows`: the mean times the screens' level, half the face's area and
    `SCREEN_GLOW.share`, 0.5), and colouring the wall's own lights toward the feed while the wall shows it
    (`wallWithFeed`: the feed in its window, the programme dimmed either side). On Sk8er Boi's verse at 0:28 (a dark
    picture, its mean about 0.06 to 0.1) the PA's face and the truss legs by the left screen take a little of its blue,
    nothing else moves; a bright picture gives more. `?screenglow=0` leaves it out.
  - **The bands across a small screen** (the owner's screenshot, 2026-12-09: "the small screens have that like... curved
    lensing to them depending on the zoom level. is that intentional ... or is that an issue?"; then: "if the moire ...
    makes sense to be there, i don't mind it, just wanted to know if that was realistic or a bug"): moiré, the LEDs'
    dots and rows drawn finer than the pixels beating against them. A camera filming a real LED wall gets it too, but
    ours came at most distances and crawled with every move: the dots and rows now fade to their mean between an LED
    two pixels across and one two thirds of a pixel across (`fwidth` of the LED's place), and the feed is mipmapped (a far
    screen reads a smaller copy, not a few of its pixels). Up close the LEDs still show.
  - **Switches**: `?film=0` the picture as it was (no passes), `?film=<name>` a look; `?screens=0` no screens and the
    wall its own, `?wallfeed=0` the side screens alone, `?screenlook=<name>`, `?screenflip=0` the feed's rows read as
    stored (on this card they come upside down), `?screenglow=0` the screens without their light. The page's `__rig.film(name)`,
    `__rig.filmTune({...})`, `__rig.screens()` and `__rig.screenTune({...})` for stills and tuning.
  - **Cost** (the free camera's bench, 81 places, 1440p, Sandstorm at 70.08 s, everything on against `?film=0&screens=0`,
    run one after the other): the median place 0.05 ms less (noise: the two passes, the grain and the feed drawn every
    other frame at 512 x 288 without the crowd do not show over a run's spread), the most any place took more 0.43 ms;
    the worst p95 10.08 against 11.44. Under the 16 ms line. The feed is drawn under the free camera too (checked: one
    frame in two). Their light, the LEDs' fade and the mipmaps (2026-12-09, the same bench, everything on): the median
    place 0.28 ms less than the day before's run with everything on and 0.32 less than its run with it off (the day's
    drift is more than they cost), the most any place took over the day before's 0.21 ms; the worst p95 11.99, under the
    16 ms line.
  - **Seen**: `spike/film-looks-sheet.png` (Sandstorm, each look: the blinders into the lens at 199.6 s, close on them,
    and the drop at 70 s), `spike/screens-sheet.png` (Sk8er Boi: the side screens from the wide shot at 0:30, the wall
    taking the feed at 1:38 from the wide shot and the pit). The first stills had the feed upside down (the singer on
    their head on the wall): its rows are turned over as they are read (`?screenflip=0`).
  - **Not done**: depth of field (split off: a test page first); the feed has no haze; the screens' light reaches the
    room's surfaces, not the haze.
- **The wardrobe** (2026-11-20; the owner, 2026-11-19, of the rebuilt players' one T-shirt, jeans and boots:
  "sounds good with neutral wardrobe for now, but we'll definitely want to do more later"; 2026-11-20, of a first
  list of six garments: "lets add more, we can be creative and can layer thing potentially";
  [src/wardrobe.ts](src/wardrobe.ts) the choosing, [src/figure-wardrobe.ts](src/figure-wardrobe.ts) the shapes;
  **`?wardrobe=0`** every player as they were).
  - **What there is**, in layers: a top (a T-shirt as before, long sleeves, to the wrist or pushed up to the
    elbow, a sleeveless one, a buttoned shirt, a hoodie); over it nothing, a jacket, a vest, a blazer or an open
    shirt, each open down the front (a jacket or a vest goes over a hoodie too); a bottom (jeans as before, shorts,
    a skirt, or the top's own cloth on down as a dress; bare legs or tights under those); boots or sneakers; a
    beanie, a cap (forwards or backwards) or a brimmed hat; and extras: shades, a scarf, wristbands, a chain, a
    tie, a shirt tied round the waist.
  - **Who wears what**: drawn from the show's seed with the rest of a player's character
    ([src/performer.ts](src/performer.ts) `characterOf`), after everything a character had before, so no player's
    hair, build or groove moves. A garment's odds are a man's or a woman's (`ODDS`), times what the kind of music
    makes of it (`TILT`, by the song's family as the finishes and the cuts read it): metal sleeveless, in leather
    and a vest, studded, never a blazer; the electric family in shades and thin ties; a dark folk-rock song in
    flannel, open or round the waist, a beanie; a warm ballad and a dream in shirts, blazers, scarves and dresses;
    hip-hop and pop in hoodies, caps, chains and sneakers; disco in open collars, waistcoats and medallions; a rock
    song in a show band's family as rock. Times what the player's part makes of it (`PART`): a drummer plays in no
    blazer, no scarf and nothing with a brim, a DJ in a hoodie or a cap, whoever sings wears a layer more often.
    And what goes with what: a tie only on a buttoned shirt, no scarf under a hood, wristbands on bare wrists, a
    hat only on hair that lies under it (a quiff, an afro, a mohawk and a bun wear none). Each piece's cloth (a
    colour and a roughness: leather shines, wool does not) is from its own table by the kind of music. The top is
    still the role's shirt colour of the finish, the jeans the finish's.
  - **The shapes**: every garment is built as the T-shirt and the jeans are, rings swept into tubes on the body's
    own bones. A layer is the body's own rings grown by its cloth's thickness and what is under it, and bound by
    the body's own weights: two layers that weighed a shoulder each by its own, wider rings slid over each other
    as an arm rose. What hangs from the hips goes with the thigh on its own side, its middle half as far. A hat is
    the head's own surface stood off it by the hair's thickness. A guitar's strap lies on what is worn.
  - **By eye** on `/band.html` (`spike/wear-b.png` the tops and layers, `wear-c.png` the bottoms, hats and
    extras, `wear-e.png` dresses and skirts standing and seated, `wear-v.png` the open layers' fronts,
    `wear-mix.png` eight bands as dealt, `wear-in-show.png` three of them in the show's light). Found and mended
    on the way: an open layer's front that was a T (two more of the tube's columns left out from the chest up:
    now its edges are drawn apart toward the collar, a V, `openTurn`); a vest that hugged a waist the hoodie under
    it hangs straight past, so the hoodie came through it; a sleeveless top that was
    a halter (its shoulders cut in on rings that are ellipses: now the T-shirt's own body with armholes); a
    dress's hem that tore across as a knee bent, then the legs through its front, then a fin standing off a seated
    lap (the binding in `hangs`); legs through a skirt at the hip (more room there, slimmer legs' tops); a brimmed
    hat's crown level with the hair. A skirt still lies badly over a drummer's lap: a drummer is dealt one about
    once in twenty-five where a woman is otherwise four times in ten, a pianist a little less often than the rest.
  - **Cost**: about a tenth of a millisecond of GPU a frame (1440p, the headless bench, with and without in turn, one round on Sk8er Boi): the singer's close shot 8.90 ms and 8.84, the guitarist's 8.20 and 8.06, the wide shot 8.41 and 8.26. A player as they were is 20,500 triangles; long sleeves add 500, a jacket 1,400, a hoodie 2,000, the most there is to wear at once 4,700.
  - **Switches**: `?wardrobe=0`; on the band's page and the drummer's `&wardrobe=0` too, and
    `&wear=hoodie,jacket,skirt,sneakers,beanie,shades` puts every player in what is named
    (`outfitAsked`). The player's compare button asks for it with the rest ("Crowd, club: before").
  - **Not done**: no patterns (a flannel is one colour: the tubes carry no picture), no logos; a hood is only ever
    down; a dress has the T-shirt's sleeves; no drawstrings, buttons or pockets but a hoodie's.
  - **Tests**: [src/wardrobe.test.ts](src/wardrobe.test.ts) (the same twenty draws whatever comes out; by build,
    by the kind of music, by the part; what goes with what; each cloth from its table; an outfit asked for by
    name; an outfit drawn with a character),
    [src/figure-wardrobe.test.ts](src/figure-wardrobe.test.ts) (the plain outfit is the player as built, to the
    point; each garment in its own stuff, off what is under it, to its hem and its sleeve; armholes; open fronts
    and their V; a layer's points sharing the bones of the body's under them; what hangs from the hips and its
    bones; hats over the hair on every cut that takes one; shades,
    a tie, a scarf, a chain, wristbands, a shirt round the waist where they are worn; a sleeve follows a bent
    arm; the wiring and the materials). A hundred and forty-nine deliberate breaks each turned one red.
- **The DJ riser's LED strip** (2026-11-20; the owner's stage spec of 2026-11-16, put off then, "lets see how the
  booth looks first"; of one thin strip along the riser's top front edge, in the show's colours, pulsing on the kick
  like the deck LEDs: "i agree, that sounds good"; [src/booth-strip.ts](src/booth-strip.ts); **`?strip=0`** the
  riser's face dark, as it was; `?booth=0` has none of the booth's lights).
  - **What it is**: 96 LEDs in a row on the riser's face to the house, just under its edge's steel trim, from end to
    end (4.7 m). Dark before the song. While it plays, the big wall's colour, low, a little higher the louder the
    song is (the mixer's left meter's reading). On each kick a pulse leaves the middle and runs out to both ends in
    a quarter of a second, white at its crest, fainter as it goes: inside a beat at any tempo the shows play.
  - **Levels, by eye** on Heaven (`spike/riser-strip.png` from the DJ's close shot, `spike/riser-strip-pit.png`):
    the first cut, 20 mm high and at half the deck LEDs' brightness, did not read from the pit; it is 40 mm and
    at eight tenths. It is a line from the pit and the band cameras and LEDs in the DJ's close shot; from the wide
    and mid cameras the crowd's heads hide it. They are mine.
  - It reads the song as the deck LEDs do (the kick lane's hits, the loudness): a stretch with no kick in the map
    has no pulse (Heaven's 70 s to 80 s), as the decks' rings have no flash there.
  - **Tests**: [src/booth-strip.test.ts](src/booth-strip.test.ts) (where the LEDs are on the riser the stage sets;
    dark before the song, the wall's colour between kicks, higher the louder; a kick's pulse from the middle, its
    crest where the time puts it, both ends alike, fainter as it goes, gone inside a fast song's beat; the page's
    wiring; the class draws what the pure part says). Thirty-three deliberate breaks each turned one red (one more
    found a check that could never be false: removed).
- **The band's light, held** (2026-11-20; the owner, of Dancing Queen's opening with a screenshot: "when all the
  spots are on someone, i think there's a bit too much of a 'glow'"; [src/shine.ts](src/shine.ts) `HOLD`,
  `heldLight`; **`?hold=0`** every lamp's light whole, as it was).
  - **What it was**: the lamps add up on whatever stands in them. At that moment the generated show has the whole
    rig on the singer: her own follow spot at its lead (6.3 of the show's units on her chest) and twenty-eight more
    heads and washes, some 21 in all, three times the follow spot. Her skin and shirt went far past white, and the
    bloom spread what was over as a pink halo round her (with the bloom off there is no halo, and a flat white
    face). It is not one moment's: over Dancing Queen, counting every lamp a player stands in as if it shone full
    on them, a player is in more than a follow spot's light in six samples of ten, and the singer had a milder halo
    at 47 s and at 65 s.
  - **What it is**: a player and the rebuilt gear take the summed light whole up to a knee (5) and less and less of
    what is over it, never more than 7.5; its colour is kept. Only what the band's surfaces make of the light is
    held: the beams in the air, their pool on the deck, the room and the wall are the lamps' own still, as a
    camera's operator holds a face's exposure and not the rig. A highlight has its own cap (`SHINE.peak`), as it had.
  - **By eye** (`spike/glow-before-after.png`, `spike/glow-before-after-kit.png`): the opening with the rig on the
    singer, a verse with the rig on the drummer (the kit was a white fog: its shells show their sparkle again), two
    choruses. At 6.5 to 9.5 the halo was gone and a face still washed out; at 5 to 7.5 a face keeps its shading.
    The numbers are mine. What is left round a player under the whole rig is the air itself, lit where twenty
    beams meet: the haze's, and right.
  - **Who holds**: the rebuilt players and gear in the show. The players and objects as they were (`people=0`,
    `detail=0`), the room's steel, the deck, the hall and the crowd do not; nor do the pages that show the band in
    their own plain lamps (`/band.html`, `/drummer.html`, `/props.html`).
  - **Switches**: `?hold=0`; `__rig.hold({ on, knee, most })` live. The player's compare button asks for it with
    the leftovers' three ("Glow, edges: before").
  - **Cost**: a few sums a pixel after the lamps' loop; not benched.
  - **Tests**: [src/shine.test.ts](src/shine.test.ts) (whole to the knee, less and less over it, never the most, no
    corner at the knee; a follow spot alone all but untouched, the whole rig down to a little over one; the
    shader's sum; who holds and who does not; the switch). Thirty deliberate breaks each turned one red.
- **Smoother beam edges in the haze** (2026-11-20; the owner's go-ahead on the graphics' leftovers;
  [src/render.ts](src/render.ts) `smoothLooks`, [src/volumetrics.ts](src/volumetrics.ts) `composite`; on by
  default, **`?hazesmooth=0`** the haze read as it was). The haze is worked out on a grid of columns (480 across
  the picture at the finest), and the picture read it by a straight line between the two nearest columns each
  way: a hard beam edge that crosses the columns at a slant drew a zipper of steps, each column a facet, plainest
  on the beam class's narrow white shafts. The picture now reads the grid through a smooth curve across its
  columns and rows (a cubic B-spline), which has no corner at a column's middle.
  - **How**: four looks a pixel instead of one. A straight-line look between two neighbours weighs them by its
    place between them, so two such looks a way, placed and shared by the curve's weights, give its four weights
    exactly (Sigg and Hadwiger's trick; the graphics card does each look's own mixing). Depth is read as it was.
  - **Not the temporal haze** that was put off on 2026-11-09 (below, "Not built: temporal haze"): nothing is kept
    from one frame to the next, so there is nothing to trail behind a fast sweep and nothing to reset on a cut.
    That is why it is on from the day it was built, where the plan had said off until seen in motion.
  - **What it changes** (`spike/haze-edges-without-with.png`: Sk8er Boi at 120 s from a band camera, Children at
    150 s from the mid camera): the shafts' stair-stepped edges are clean lines. An edge is also a little softer:
    a hard step between two columns rises over two columns where it rose over one. A level haze and a steady
    slope come out as they went in (nothing is dimmed, brightened or moved).
  - **What it costs** (1440p, with and without, in turn): the singer's close shot 8.61 ms of GPU and 8.73, the
    drummer's 7.18 and 7.04, the wide shot 8.49 and 8.20: a tenth of a millisecond in the mean, inside the rows'
    spread but for the wide shot.
  - **Switches**: `?hazesmooth=0|1` over either look (`?post=off` is without it); `__rig.render({ hazeSmooth })`
    live; the bench's `post-hazesmooth` row is the signed-off look with it alone. The player's compare button is
    the leftovers' now ("Glow, edges: before": this, the shadows' widening edges, the players' small detail, and
    the band's light held).
  - **Tests**: [src/render.test.ts](src/render.test.ts) (the two looks are the curve's four weights; a row read
    that way is the curve through it; level and slope kept; a hard edge with no corner, rising over two columns,
    the same either side; the shader's lines; the page tells the haze),
    [src/planner-switches.test.ts](src/planner-switches.test.ts) (the button's words are ones a page reads).
    Thirty-six deliberate breaks each turned one red. The shader's own sums are pinned by their text and judged by the
    captures.
- **Shadows in the haze: built, and left off** (2026-11-20; the owner's go-ahead on the graphics' leftovers;
  [src/shadows.ts](src/shadows.ts) `airSeen`, [src/volumetrics.ts](src/volumetrics.ts); **`?hazeshadows=1`**). The
  band cast shadows on surfaces and none in the air: a beam showed on in the haze behind whoever it hit. With the
  switch, a lamp that has a shadow map lights the haze only where it sees it: each froxel's stretch of a ray
  inside the lamp's cone is looked up in the map at three depths.
  - **What it changes** (forty pairs of frames, ten moments of Sk8er Boi and of Someone Like You from the wide
    and a band camera): in 18 of the 40 no pixel moves by 4 levels of 255; in the strongest, the piano song's low
    pink lamps behind the grand, a soft dark fan in the haze on the grand's far side, 22 levels at the most over
    a tenth of the frame. It is where it should be and it is smooth; it is faint, because the lamps that have
    maps are the ones on the band, and their beams end on the deck a metre or two behind a player: there is
    little air in a shadow to darken.
  - **What it costs** (1440p, with and without, in turn): the singer's close shot 9.00 ms of GPU and 8.54, the
    drummer's 7.58 and 7.24, the wide shot 8.94 and 8.16; the slowest frames 10.1 ms and 9.1. Half a millisecond
    for the looks, which sit in the haze's hottest loop.
  - So it is off unless asked for, and the haze's kernel without it is the one it was, to the instruction (the
    looks are compiled in only with the switch). The owner's call. It would earn its cost in a show with lamps
    low behind the band shining through it at the house.
  - `volumetrics.ts` had one stray byte in a comment that made it no valid UTF-8 (editors refused it): mended.
  - **Tests**: [src/shadows.test.ts](src/shadows.test.ts) (the looks along a stretch; lit or not by what the map
    holds; the shader's and the haze's lines; the page's switch). Eighteen deliberate breaks each turned one red.
- **A shadow's edge widens with the distance from what casts it** (2026-11-20; the owner's go-ahead on the
  graphics' leftovers; [src/shadows.ts](src/shadows.ts) `penumbraOf`, `widenOf`). Every shadow's edge was one
  width, about 2 cm: a foot's on the deck as soft as a head's from two metres up. A real lamp's lens has a width,
  and the edge it draws grows with the gap between the caster and the surface. Now:
  - **where a caster touches** (a foot on the deck, a hand on a guitar's face) the edge is the map's own fineness:
    the four texels round the point, 3 to 15 mm by the lamp;
  - **further from it** the edge takes more of the wide filter (the sixteen texels every edge had), all of it at
    3.6 cm: by how far before the surface the casters stand (the mean of the depths that shut the wide filter)
    and the lens's width, `SHADOW.lens` 20 cm (a head two metres over a deck 12 m down a spot's beam: 4 cm);
  - the wide filter's steps are as far apart as the thinnest thing that casts (`SHADOW.thin`, 1.2 cm: a stick, a
    stand's tube), so nothing thin casts in beads.
  - Four more texels read a lamp with a map, a point it lights. **By the bench** (1440p, two rounds, with and
    without): the singer's close shot 8.72 ms of GPU and 8.64, the drummer's 7.19 and 6.91, the guitarist's 8.21
    and 7.93, the wide shot 8.24 and 8.16; the slowest frames 9.3 ms at the most (9.1 without).
  - `?penumbra=0` (the band's page and the drummer's too): every edge the one width it had.
  - Looked at on the band's page (the singer's shadow on the deck, the wedge's) and in the show's three close
    shots: crisp at the feet, softer along the shadow. Subtle at a shot's distance, as it should be.
  - **Tests**: [src/shadows.test.ts](src/shadows.test.ts) (the edge's width by the lens and the gap; how much of
    the wide filter it takes; the wide filter's steps; the maps tell the lens or none; the shader's lines say
    the same sums). Twenty-six deliberate breaks each turned one red.
- **Small detail on the players** (2026-11-20; the owner's go-ahead on the graphics' leftovers;
  [src/figure-detail.ts](src/figure-detail.ts) `SMALL`). The stage's objects gained fine detail in a close shot
  and the players had none: a hand was bare of nails, a T-shirt ended in no hem, jeans had no seam. A player now
  has what a costume has when one looks close, on the body's own bones, in a group of its own: the fingers'
  nails; the collar's rib and the sleeves' hems; the belt's loops; the jeans' outer seams, fly and hems' stitching;
  the boots' soles and laces. About a thousand triangles a player beside the body's twenty thousand.
  - **Shown by the shot, as a piece's is** (`fineFrom`, decided where the shot starts and held through it), from a
    player's own reach: `PERSON_FINE`, 10 m, the band's close shots' distance (a nail is two pixels there). The
    wide, middle and band shots draw none of it. `?small=0`: never (the band's page and the drummer's too).
  - Its colours are the player's own: a nail the skin's toward a pale pink, the jeans' thread their colour a
    little toward tan, the ribbing the shirt's a shade darker.
  - **Found on the way, and fixed for every shot:** the boot's shaft was a hair wider than the jeans' leg, so its
    open top stood round the leg as a jagged collar and the jeans came out through it lower down. It goes up
    inside the leg now.
  - Looked at on the band's page, with and without: the hands on a guitar, a collar and a sleeve, the waist, the
    boots. The first cut's thread was loud (a tan bar down the fly); it is quieter and thinner now.
  - **By the bench** (1440p, two rounds, with and without): the singer's close shot 8.71 ms of GPU and 8.75, the guitarist's 8.03 and 8.03: nothing measurable (the slowest frames within the runs' own spread).
  - **Tests**: [src/figure-detail.test.ts](src/figure-detail.test.ts) (each piece where it belongs and on the
    right bones, proud of what it lies on; the body whole without it; a closed hand's nails at its fingertips;
    the reach; the pages' switch; the colours). Fifty-six deliberate breaks each turned one red (one only after
    the sleeve's hem was checked at the sleeve's very end).
- **Finishes for the rest of the gear** (2026-11-20; the owner's go-ahead on the graphics' leftovers;
  [src/finishes.ts](src/finishes.ts), [src/prop-materials.ts](src/prop-materials.ts) `finished`). A finish
  coloured the kit, the guitars, the bass and the wardrobe; the amps, the keyboards, the rug and the DJ booth were
  the same black, grey and red in every kind of music. A finish now has them too:
  - **the amps**: their covering, the cloth's weave (painted in its colours), the piping and the control panel.
    Black with black cloth and no pale piping (black); tweed with wheat cloth and a chrome panel (natural); cream
    with wheat cloth and gold piping (white); seafoam with silver cloth, the guitar's colour (sparkle); navy with
    silver-blue cloth (blue). The PA, the subs, the wedges and a stand's foot keep the black covering.
  - **a keyboard's case and a grand's** (its rim, lid, legs, desk and bench): a wooden keyboard and a walnut grand
    (natural), a white keyboard and a white grand (white), a red keyboard and a white grand (sparkle); black in
    the others.
  - **the kit's rug**, painted in the finish's colours: charcoal with dark red (black), earth and olive (natural),
    pale with dusty blue and rose (white), purple, teal and pink (sparkle), a blue field with red borders (blue).
  - **the DJ booth's body**: black, navy, white or wood, by the song's finish.
  - `cherry` is still the look every show had, to the number: `finished(FINISHES.cherry)` is the table of what each
    material is as it stood, and the painters paint the same rug, cloth and panel from it. `?finish=<name>` as
    before.
  - The band's page draws the song in its own finish now, as its show does (`&finish=<name>` any of them): it drew
    every song as built.
  - Looked at on the band's page: a five-piece in all six, the grand in three, the booth in four.
  - **Tests**: [src/finishes.test.ts](src/finishes.test.ts) (cherry's gear as built and the table unmoved by it;
    every finish's gear whole and what it says it is; what a finish moves in the table and what it leaves; the
    painters paint a finish's colours), [src/set-detail.test.ts](src/set-detail.test.ts) (an amp's cabinets and
    head in the amp's own covering and the rest in the black; a keyboard's case, the grand's and the booth's body
    in their own). Forty-eight deliberate breaks each turned one red.
- **Real shadows on the band's page and the drummer's page** (2026-11-20; the owner, of the graphics' leftovers:
  "everything in both lists sounds good ... go ahead and build any of them that you have everything you need";
  [src/page-stage.ts](src/page-stage.ts) `pageLamps`, `castPage`). The two pages drew the show's objects and players
  in the show's light, and without its shadows: a look judged there was not yet the show's. Now each page's four
  lamps cast (the maps have six slots, so every lamp of a page has one, at once: a page's lamps never change), on
  the page's floor and wall, the objects as they were and rebuilt, and the players; what casts is what casts in
  the show. `&shadows=0`: neither page has them. Both pages' captures (`__band.shot`, `__drummer.shot`) pose their
  players and draw the maps first, so a capture from a tab that is not in front is the picture a frame would be.
  - Looked at with and without, on the band's page from its own view and the singer's close one, and on the
    drummer's page.
  - **Tests**: [src/page-stage.test.ts](src/page-stage.test.ts) (a page's lamps as the maps read them; all four
    cast, each marked beside its radiance, their maps drawn, for the page's camera; a map changes hands at once;
    the two pages' wiring by their text). Twenty-eight deliberate breaks each turned one red.
- **A keyboard among other players: where it stands** (2026-11-20; the owner, of A Way Away on the band's page:
  "when there's a piano/singer in combinations with other instruments, we should review the positioning, as seen
  here with the piano and drums on A Way Away"; [src/stage.ts](src/stage.ts) `SET.duo`, `SET.forward`). Every
  line-up with a grand or a keyboard was looked at from above and from the house; three placings were off:
  - **A still song's grand with a kit** (A Way Away, the library's one): the kit stood straight behind the grand, on
    the far side of its open lid from the house, its rug under the piano's legs. Now the two stand side by side: the
    grand the house's left and forward, turned a little so its singer faces the house; the kit the right and
    further back, turned a little to the pianist. A grand alone is as it was (the platform's middle, side-on), and
    any other still player keeps the kit behind them.
  - **A keyboard with no guitarist before it** (eight songs: Midnight Runner; Hurricane, Too Close, Stiff Kittens,
    the Vagrant Story opening; Clubbed to Death, In This World, Once Upon a Time): it kept the back left corner,
    behind a place where nobody stood, the front line lopsided to the bassist's side. Now it stands forward in
    the guitarist's place, across from the bassist: the grand on a slow song, the keyboard on its stand on the
    others. Behind a guitarist it keeps the back corner. Nobody else moves.
  - **The grand in the back corner** (Dancing Queen, Only the Good Die Young, Livin' for You): its bench stood
    14 cm from the platform's edge, the pianist's back over it. The grand is 40 cm in.
  - **Why the layout's checks passed the first:** a kit's footprint was a box about the drummer's throne, and the
    drums stand before the drummer: the kick's front was outside it. A kit's footprint is its rug now (a piece's
    `footAt`: a footprint that does not lie about its foot), and the bench is checked with the grand.
  - **The drummer's close shot** ([src/band-cameras.ts](src/band-cameras.ts)): from the stage's middle side of a
    kit that stands to one side, the way it is turned (it was from the house's right always). In the middle of
    the stage, as it was.
  - The band page's capture (`__band.shot`) poses the band at the page's time before it draws: a tab that is not
    in front draws no frames of its own, and its players stood unposed in the picture.
  - Looked at on the band's page from above and from the house (six line-ups, before and after), and in the show
    on A Way Away from the wide, middle, pit and band cameras and the two close shots.
  - **Tests**: [src/stage.test.ts](src/stage.test.ts) (the kit's footprint is its rug; a grand's bench whole on
    the platform, a body's room from its edge, in every line-up with a grand; the grand and the kit side by side,
    a grand alone and any other player's kit as they were; a keyboard forward where no guitarist stands and in
    the back corner behind one; four more line-ups in every class through the layout's own checks),
    [src/band-spots.test.ts](src/band-spots.test.ts) (the drummer's close shot before a turned kit, clear of the
    grand), [src/cables.test.ts](src/cables.test.ts) (the cables' lanes over the new placings).
    Thirty-eight deliberate breaks of it each turned one red.
- **The crowd is drawn nearest first, wherever the camera stands** (2026-11-20; the owner, of the camera that looks
  back at the house costing 12.8 ms of GPU: "yeah, we can trim it"; [src/crowd.ts](src/crowd.ts) `nearestFirst`).
  The crowd's 3 800 figures were drawn front to back from the house for every camera: the cheapest order from the
  house, where a figure hides the ones behind it before they are shaded, and the dearest from the stage, where each
  was painted over the ones behind. Which part of the picture cost what, that camera held (`cam=reverse`, Sk8er
  Boi's bars 52 to 55, 1440p, the picture's own share of the frame): the shadows 0.2 ms, the rebuilt players, the
  laser landings and the stage's detail nothing measurable, and the figures 4.8 of its 8.0 ms (3.2 with the old
  crowd of one surface). Now the two meshes and the raised arms are filled in the order of each figure's distance
  from the camera that stays, at every sharing out of the crowd's detail (when a camera has moved half a metre).
  - **By the bench** (the same bars from each of the scene's cameras, one round; GPU a frame): from the house
    camera 12.77 ms before and **8.03** now, its slowest frames 18.8 ms before and 14.4 now; from the side 8.23
    and 7.89; the wide, low, mid, aerial, crowd and pit cameras as they were (8.3, 7.4, 8.0, 8.9, 7.6 and 7.0 ms,
    each within 0.25 ms). Those eight cameras are 97 % of the library's shows' time; none had been timed but the
    wide one and the close shots.
  - The picture is the same: looked at in one frame from the stage and one from the house.
  - **Tests**: [src/crowd.test.ts](src/crowd.test.ts) (every figure once and none nearer than the one before it,
    from six cameras; from the stage the front rows first; no camera, the figures' own order; the scene's wiring).
    Fifteen deliberate breaks of it each turned it red.
- **More hairstyles** (2026-11-20; the owner: "lets also add the wardrobe task to build more hairstyles too";
  [src/head-detail.ts](src/head-detail.ts) `CUTS`, [src/performer.ts](src/performer.ts) `CUTS_OF`, `CUT_TILT`).
  Every player wore one of three heads of hair: short, long or tied back.
  - **Twelve cuts** on the same head: the three as they were (to the number: checked against the commit before),
    and nine more. *Buzz* (cropped to a few millimetres), *bald*, *quiff* (short at the sides, a wave up off the
    forehead), *mohawk* (the sides cropped to the skin, a ridge six centimetres tall over the middle from the
    forehead to the nape), *afro* (a round head of it, standing five centimetres off the skull), *shag* (a fringe,
    tousled, to the collar), *bob* (straight, to the chin), *shoulder* (to the shoulders), *bun* (tied up and wound
    into a ball at the back). A cut is a row of numbers: its hairline, how far it stands off the skull, its quiff,
    a ridge, a curtain's length and how far it is drawn in, a tail or a bun. What hangs (a curtain, a tail) swings
    from the hair's two bones as long hair did.
  - **Who wears which**: a player's hair is drawn as it always was (short, long or tied: who has which has not
    changed, nor anything else of a character), and the cut is one of that hair's by a draw of its own. Short
    hair, a man's: short 40 %, buzz 20, quiff 13, shag 13, bald 6, afro 4, mohawk 4; a woman's: a bob 40 %, short
    35, a shag 25. Long hair: long or to the shoulders (a woman's a bob too). Tied: a tail or a bun.
  - **The kind of music tilts the odds**, by the song's family as the finishes read it: metal long, shaggy,
    cropped or shaved, and no quiffs; an electric band cropped, with mohawks; a dark folk-rock song shags; a
    ballad's band bobs, buns and shoulder-length hair; a disco band afros (eight times as likely); a rock song in
    one of the show bands' families mohawks and quiffs. Over the library's 57 bands (218 players) 126 wear a cut
    that is not the hair they drew: short 50, shag 36, long 30, shoulder 21, buzz 18, bob 15, tied 12, quiff 8,
    afro 8, mohawk 7, bun 7, bald 6.
  - **Switches**: `?cuts=0` on the rig page (every player in the hair they drew, as before); the band's page takes
    `&hair=<a cut>` to put one on everybody.
  - **Not done**: no curl is drawn (an afro is a smooth round shape: the head's mesh is too coarse for one), no
    beards, no hats, no dyed hair; the crowd's figures are as they were. Each cut was judged from three views of
    one head on the band's page (rig/spike/hair-cuts.png), none in the show's light or in motion.
  - **Tests**: [src/figure-detail.test.ts](src/figure-detail.test.ts) (every cut builds on either build with the
    forehead and the eyes clear; each cut's own shape; what hangs), [src/performer.test.ts](src/performer.test.ts)
    (a cut is one of its hair's; the odds; the kind of music's tilt; a character otherwise as it was),
    [src/band-rig.test.ts](src/band-rig.test.ts) (the band's players and its drummer by the kind of music; the
    pages' wiring). Forty-six deliberate breaks of it (each cut's shape, what hangs and swings, the odds, the tilt, the band's and the pages' wiring) each turned one red.
- **The hall, and the room's own light** (2026-11-20; the owner, of the rebuilt trusses: "the lighter gray trusses
  now look like they are kind of floating in some shots because they're so much more visible. i suppose we should
  add like... arena work to the list? perhaps we could add like ambient light metering and such?";
  [src/hall.ts](src/hall.ts), [src/room-light.ts](src/room-light.ts)). The scene was a floor in a void. A truss
  mirrored a glow that was the same the room over and took a beam's light, while the floor it stood on, and
  everything round it, was lit only where a beam's own pool fell: bright steel over black. The portal's legs stood
  on a plane no light reached, and the house trusses' hangs ended in nothing 18 m up.
  - **The room's own light** ("ambient light metering", as I read it: the room lit by a measure of the show's own
    light). Each frame the lamps are metered: where each cone's light lands in the hall (its axis and a ring of
    rays round it, against the hall's box: the deck, the crowd on the floor, the walls, the roof) and how much of it
    the haze scatters on the way (0.6 % a metre, three tenths of a beam at the most); the lasers' beams too, each to
    where the rig ended it. What lands is given back by what it lands on (the deck 0.22, the crowd and the walls a
    tenth), what is scattered glows from the middle of the beam; both are gathered by the hall's plan in three cells
    by four into one soft light a cell, at the light's own middle and in its colour. Twelve lights, whatever the
    rig does. What takes them: **the floor**, **the crowd** (a third of it, worked out a vertex: the front rows
    in the stage's glow; at more the nearest figures read as the plain shapes they are), **the trusses and the fixtures** (in place of the glow they mirrored, which was the same
    at the back of a dark house as over a bright stage) and **the hall**. A strobe's flash lights the room; a
    blackout is black. A cell's light is eased toward a ceiling (`ROOM_LIGHT.most`), its colour kept: a dim
    look's light is all there, and a room full of light is no brighter than a bright room (the floor beside a
    stage under every lamp at once read light grey without it).
  - **The hall** (a scene's `hall` piece: its walls' planes and the height of the steel the rig hangs from; the
    house has one, the other scenes none and are as they were). It is laid out from the scene's own pieces:
    - *the roof*: ten lattice girders across the hall, each on a column at either wall, purlins and a deck over them;
    - *the rigging*: an I beam along the hall under the girders over every line the rig hangs from. The six hangs
      of the house trusses end on one; each house truss (32 m between its hangs) gets three chain hoists, each
      chain up to a beam; the scenic covers hang on wires;
    - *the feet*: a plate and a collar under each of the six truss legs that stand on the floor (the portal's, the
      upstage pair, the FOH structure's);
    - *the walls*: dark panels over a concrete dado, rails along them, a gantry with a handrail round three sides
      at 10.4 m, six doors in the side walls and two in the back with a lit green sign over each, two ducts under
      the roof; behind the stage a black wall and a drape, unlit: the picture's backdrop stays black.
    Everything keeps to the shell (within 1.5 m of a wall, or over the steel's underside, the ducts high in the
    corners): no fixture and no camera is inside any part of it, and the air the beams use is as it was.
    One mesh of 10 800 triangles, each part's albedo on its vertices.
  - **A lamp's own pool on the hall**: a beam aimed at the roof lands on it. The meter lists, for the roof and each
    of the three walls the house sees, the cones that reach it at all (their axis, or their edge), and a surface
    loops over those and no others. The hall's paint shows a fifth of a pool (`HALL.pool`: at the whole of it the
    pools on the roof were the brightest thing at the top of a wide frame) and a little over twice the room's
    light its albedo alone would (`HALL.room`: for the light that has been round the room more than once).
  - **Levels, by eye** (`ROOM_LIGHT.gain` 14, `soft` 10 m, `most` 30): set from Rooster in the side, wide, reverse
    and band shots at four moments, so that the floor reads round the stage in a full look and the back of the hall stays near
    black until light goes there. They are mine, not the owner's.
  - **Switches**: `?hall=0` (the hall not drawn), `?ambient=0` (no room light: the floor, the crowd and the steel
    as built, the hall lit by the lamps' pools alone); both, the show as it was. The player's compare button was
    theirs ("Hall: off") until the graphics' leftovers took it. And `?cam=<preset>`: the show from one of the scene's cameras throughout (as the
    page's camera buttons hold it), for the bench, whose rows were only ever timed from the show's own shots.
    With `&camtrack=` (-1 to 1) and `&camlift=` (0 to 1) it holds that camera where it travels along its track and up its
    crane (2026-11-21, `src/rig.ts` cameraPlace; `.claude/keep/bench_travel.mjs` benches each end against its own place).
  - **A song starts dark** (the owner, 2026-11-21: "we want to make sure that we aren't loading in to a song with a
    random laser or two already lit, it should always start dark (okay to have the LED screen lit though)"; `src/cues.ts`
    `OPENING`, `openingOf`, `openingFade`, `openingLevel`). Every light and laser (the band's follow spots too) is held dark
    until the song's first sound, the earliest hit of any of its lanes, and comes up from it over the song's first bar
    (one to two and a half seconds, smoothly); the wall, the booth's screen and its LEDs are not held. And a laser mask or
    a chase that follows a lane shows nothing until that lane first plays in the song (it had stood on its first beam
    waiting: 52 of the library's 57 shows lit a floor laser or two on the first downbeat, before a note).
  - **Cost** (the headless bench, 1440p, the finest grid, with them and with `hall=0&ambient=0`, in turn, two rounds; GPU a
    frame, mean): Sk8er Boi's singer's close shot 8.83 against 8.69 ms, its drummer's 7.28 against 7.11, its wide
    shot 8.43 against 8.35: 0.13 ms more over the three, and the slowest frames (the 95th percentile, uncapped)
    14.0, 10.8 and 14.6 ms where they were 13.9, 10.6 and 14.3. The first cut cost 0.93 ms: every part of the
    hall looped over every lamp that reached any of it, the crowd took the room's light a pixel, and the wall
    behind the stage was lit. The lists by surface, the unlit wall and the crowd's light a vertex took it to
    this. Held on the camera that looks back at the house (`cam=reverse`) the wide shot's bars cost 12.76 ms
    with them and 12.91 without, and from the side (one round) 8.20 against 7.80. **That camera at the house
    is the show's dearest, hall or no hall**: 12.8 ms of GPU on those bars and its slowest frames 18 ms, over a
    60 Hz frame. It had not been measured before, and it was the crowd's draw order: trimmed the same day ("The
    crowd is drawn nearest first", above). (Benched before the ceiling on a cell's light went in: one division a
    cell a frame, on the page's own thread.)
  - **Not done**: no laser's dot where a beam ends on a wall; the hall casts no shadow and takes none (a truss
    does not shade the roof's pools); seats and stands (the hall is a flat floor, as the house was laid out); the
    room's light does not reach the band, the stage's objects or the haze. Looked at in still frames of one song,
    not watched over a song.
  - **Tests**: [src/room-light.test.ts](src/room-light.test.ts) (where a ray ends; the cells; a lamp metered, a
    wide one, the lasers; the lists by surface; what a surface takes; the page's and the scene's wiring),
    [src/hall.test.ts](src/hall.test.ts) (the scene's piece; the plan from the house's rig; every hang on a beam,
    every chain and wire up to one, every leg on a foot; the shell, and every fixture and camera clear of it; the
    meshes). A hundred and twenty-seven deliberate breaks of it (where a ray ends, the meter, the lists, what a
    surface takes, the plan, the meshes, the loader's checks, the page's and the scene's wiring) each turned
    one red. Two more showed lines the code did not need (the ring of rays that carries a lamp's light lands
    between its axis and its edge, so it tells the lists nothing; a truss with no hang needs no skipping) and
    those are gone. The shaders themselves (`litByRoom`, `litByReach`) are checked by eye and by the bench.
- **The singer's mouth** (2026-11-20; the owner: "whenever there is a note for the singer, we should have their mouth
  open, and we could vary the amount it's open, either by volume or pitch? and then have it close between notes. i
  noticed a few times that it stayed open between notes or didn't open during a note";
  [src/performer.ts](src/performer.ts) `MOUTH`, `mouthAt`). The jaw went with the lean into the mic: open from half a
  second before a block of phrases to 0.7 s after it, through every rest of under two seconds, and shut through a
  line given to the crowd. It goes by the voice's notes now (the pose's `mouth`; the lean is the body's alone):
  - **Each note opens it**, from 0.02 s before the note over 0.07 s, and it shuts over a tenth of a second as the
    note ends: a rest of a tenth of a second shuts it. Four in five of a transcribed voice's notes run end to end,
    so two of those part with a dip between them, to under half, and the mouth moves on every note.
  - **How far**: three tenths open at the least; the rest by how loud the voice's own stem is there (the map's
    envelope, half of it: from 8 dB under the song's sung level to 6 dB over it), how high the note is in the
    singer's own range (three tenths) and how long it is held (two tenths). A song with no envelope goes by the
    last two.
  - **Where the stem is silent under a note the mouth shuts** (shut 26 dB under the sung level, open at 18): a
    transcribed note runs on to the next one's start, past the end of the sound. The stem is 20 dB and more under
    the sung level for a tenth of Rooster's sung time and nearly a fifth of Hells Bells'. So a note the voice does
    not sound does not open the mouth: the rule as the owner gave it, read by what is heard.
  - A line given to the crowd is sung too (the mic held out, no lean). A player who sings from an instrument opens
    theirs on the voice's notes; nobody else's opens.
  - Looked at on Rooster's singer in three frames (rig/spike/mouth-low-rest-wide.png: a low quiet note, a rest
    inside a phrase with the singer still at the mic, the song's loudest high note); not watched over a song.
  - **Tests**: [src/performer.test.ts](src/performer.test.ts) (open on every note, shut in a rest and where the
    stem is silent; the dip; how far by level, pitch and length; the crowd's line; who sings; every note and rest
    of the repo's songs), [src/band-rig.test.ts](src/band-rig.test.ts) (the band hands the singer the stem),
    [src/figure-detail.test.ts](src/figure-detail.test.ts) (the jaw by the pose's `mouth`). Thirty-five
    deliberate breaks of it each turned one red.
- **Real shadows** (2026-11-20; the owner, of what was left on the graphics: "lets do the fingers and real shadows";
  [src/shadows.ts](src/shadows.ts)). Until now a surface was lit by every cone it stood in, whatever stood between: a
  singer threw no shadow on the deck, a guitar none on the shirt behind it, the drum riser none across the stage.
  - **What casts, and on what.** The band and what stands on the stage cast (the players with what they hold, the
    kit, the backline, the risers, the booth); the deck, the stage's objects and the players themselves are shaded.
    Not the crowd (nothing of the band's stands between it and a lamp that lights it), and not the haze: a beam still
    shows in the air behind whoever it hit.
  - **Which lamps.** A shadow needs what its lamp sees: a depth map from the lens along the beam. The room has over a
    hundred cones, so only six cast at once (`SHADOW.slots`), their maps side by side in one strip of depth texture.
    Each frame the six are the lamps that put the most light on the band, what the camera frames large counting most
    (a drummer's close-up had none at first: the six brightest lamps on the whole band were all on the front line).
    A lamp keeps its map against a challenger until that one is clearly brighter. A map changing hands between two
    lit lamps fades over a quarter of a second; a lamp that comes on or goes dark brings and takes its shadows with
    its light, and a camera cut has the new shot's shadows on its first frame.
  - **The lamps without a map.** About thirty lamps light the band at once, and the six with maps carry some four
    tenths of that light (measured on The Metal), so their shadows alone were faint and nothing was dark where a
    foot met the deck. The rest take the shadows of those with a map: where the mapped lamps' light on a point is
    blocked by a share, the others' light on it is dimmed by three quarters of that share (`SHADOW.rest`). A busy
    look's shadows are soft and many, as on a real stage; a solo under one follow spot has one hard one.
  - **The edge** of a shadow is filtered over sixteen points of the map, weighted so it moves smoothly with its
    caster: about 2 cm wide under a follow spot, wider under a wash (whose map is coarser). A see-through thing (a
    guitar's strings) casts nothing.
  - **Switches**: `?shadows=0` (none; every shader as it was), the player's compare button ("Shadows: off"), and on
    the rig page `__rig.shadows()` (each map's lamp, and the share of the band's light the six carry),
    `__rig.shadows(false)` and `__rig.shadowStrip(name)` (saves what each casting lamp sees, to check a map by eye).
  - **Its cost** (the headless bench, 1440p, the finest grid, with against without in turn, two rounds): GPU a frame, mean: Sk8er Boi's singer's close shot 8.53 against 8.23 ms, its drummer's 6.73 against 5.71 (the most: the kit is drawn into six maps), its guitarist's 7.78 against 7.38, its wide shot 7.81 against 7.59, Someone Like You's pianist's 9.18 against 9.19 (a cut's dissolve is in those bars: its slowest frames 14.6 against 14.5), Sandstorm's DJ's 5.51 against 5.28; 0.4 ms more over the six. On the page's own thread the maps are about 1.5 ms a frame (six more draws of what casts; 2.4 ms at the worst over eight seconds of The Metal in the browser), and the bench's slowest frames (the 95th percentile of a frame's whole time, uncapped) are some 3.5 ms slower with them: 14.0 against 10.3 ms in the singer's shot, 10.3 against 7.4 in the drummer's, 13.7 against 9.8 in the wide; all under 16.7.
  - **Two things three does that this had to work round**: a scene with a background colour clears the whole render
    target at every draw whatever `autoClear` says (each lamp's map wiped the ones before it, and only the sixth
    lamp cast), so the background is put by while the maps are drawn; and a material drawn in place of a scene's
    own has blending on (its `transparent` comes out undefined), so the strip's colour target keeps an alpha.
  - **Tests**: [src/shadows.test.ts](src/shadows.test.ts): how much of a player a cone takes in; each lamp's light on
    the band; which lamps cast, and a holder kept; the camera's say; a map's camera against the sums the shader does
    (a point lands where three drew it, column, row and depth); the filter's steps; the dimming of the lamps without
    a map; the slots, their marks in the light buffer and what the surfaces read of them; the fades, a lamp coming
    on and going dark, a cut; the maps drawn a slot at a time with only what is in the lamp's cone, and the page's
    renderer, scene and casters left as they were; what is tagged to cast; the page's wiring. A hundred deliberate breaks of this code: ninety-nine turned a test red, and one changed nothing (a target behind the camera counts least by the frame's own test already). The lookup in
    the surfaces' shader itself (`shadowOf`) runs on the GPU and is checked by eye: by the captures, and by the
    strip of maps.
  - **Not done**: shadows in the haze (a beam lit behind its player); shadows on the band and props pages; a
    penumbra that widens with the distance from its caster (the edge is one width a lamp).
- **The stage upgrades** (2026-11-20; the owner: "lets do the fingers and real shadows, followed by the stage upgrades
  after that"): the room itself, cables on the deck, and chrome that read dark.
  - **The room rebuilt** ([src/room-detail.ts](src/room-detail.ts), drawn by [src/scene.ts](src/scene.ts); `?room=0`
    the room as it was). A truss was a lattice of square bars, and every fixture in the house the same box, fork and
    tin can whatever it was, all in a dark paint no beam ever lit.
    - *A truss* is four round chords with a zigzag of round braces down each of its four sides and a frame at each
      end, in a dull aluminium that the beams light where they cross it. (As polished metal every truss in the
      house glowed the room's grey from end to end and read as a wireframe: it is mostly a grey thing in the light
      now, a little a mirror. Its tubes are a little heavier than a real truss's, so a brace is not thinner than a
      pixel from the house cameras.)
    - *A fixture is drawn by its class*: a spot a turned barrel with a vent ring and a bezel on a fork with round
      ends; a beam the same fork, a shorter head and a bigger, rounder glass; a wash a wide short head whose face is
      a honeycomb of LED cells; a laser a projector's box with cooling fins and a small window on a bracket; a
      strobe a wide flat panel; a blinder a two-cell lamp. A moving head's back clears its fork however it tilts.
      Their housings are near-black and take the beams' light and its highlights like the stage's objects.
    - *The LED wall's frame* is a bezel round its face, a back, and legs to the floor; it was one slab behind it.
    - Its cost, by the headless bench (1440p, the finest grid, rebuilt against `room=0` in turn, two rounds; GPU a
      frame, mean): Sk8er Boi's singer's close shot 8.64 against 8.53 ms, its wide shot (the whole room in frame)
      8.28 against 7.99, Sandstorm's DJ's 5.39 against 5.38; the frame's whole time unchanged. 174 to 832 triangles a
      fixture, 99,000 for the house's 165 where the old ones were 24,000.
  - **Cables on the deck** ([src/cables.ts](src/cables.ts); `?cables=0` a swept floor). Each mic stand's, wedge's,
    keyboard's and amp's cable runs to the nearer lane (along the platform's front, behind the wedges; along its
    back) and down it to a stage box at the platform's corner on its own side; no cable crosses the middle, where
    the players stand and walk. Every run lies a little apart from its neighbours and wanders a little (seeded by
    where it starts: a stage is the same every time), is taped down every couple of metres, and a thicker snake goes
    from each box over the platform's side to the floor. A DJ's booth has none (its own are inside it). They take
    the band's shadows and cast none.
  - **Chrome mirrors the deck** ([src/shine.ts](src/shine.ts) `SHINE.deck`). A shiny thing mirrored the lamps and
    the room's faint glow and nothing else, so a stand a metre over a lit deck read dark wherever it turned from
    the lamps. It mirrors the deck under it now: the light that falls on a level deck at that point, at the deck's
    own albedo, in the rays that look down. Lacquer takes a little of it too; cloth none.
  - Not benched on their own: the cables (about 4,100 triangles on a four-piece's stage) and the mirrored deck (one
    more sum a lamp in a shiny surface's shader).
  - **Tests**: [src/room-detail.test.ts](src/room-detail.test.ts) (a truss's chords, its braces' zigzag from chord
    to chord, nothing through its middle; each class's parts where the scene poses them, the glass facing down the
    beam, a moving head clear of its fork, the fixed lamps' shapes; the triangles; the wall's frame clear of its
    face; the scene's wiring), [src/cables.test.ts](src/cables.test.ts) (a cable a piece to a box on its own side;
    the lanes, the players' marks left clear; the wander, the same every time; the tape; what is drawn),
    [src/shine.test.ts](src/shine.test.ts) (the mirrored deck is the scene's deck). Eighty deliberate breaks of this
    code each turned one of them red; an eighty-first showed a branch that did nothing (an amp's own way to the
    back lane, which the common way already took), and that branch is gone. How the room, the cables and the
    chrome look is checked by eye, from the captures.
- **A dissolve's slow frames** (2026-11-20; the owner's list: "fixing spikes and stuff"). While a camera cut
  dissolved, both shots were drawn every frame: the whole show twice, the slowest frames it has. The outgoing shot is
  fading out under the incoming one for a fifth to a third of a second, too short for a held picture to be seen as
  held, so it is drawn on the dissolve's first frame and kept ([src/cues.ts](src/cues.ts) `outgoingDue`; drawn again
  only where a dissolve outlasts half a second; every frame in an export and in a still picture). By the headless
  bench on Someone Like You's bars 32-33 (a cut dissolves in them; 1440p, the finest grid, two rounds): the slowest
  frames' GPU time (the 95th percentile) 9.9 ms where it was 14.6, and the same without shadows (9.8 where it was
  14.5); the frame's whole time at that percentile 13.6 ms where it was 18.2. Tests:
  [src/cues.test.ts](src/cues.test.ts) (when the outgoing shot is drawn, and the page's asking; eight deliberate breaks each turned it red). Checked by eye on
  one frame caught mid-dissolve at play speed (both shots there, blended); not judged in motion.
- **The drummer's page draws the show's drummer** (2026-11-20; the owner's list: "like the drummer page").
  `/drummer.html` drew the first kit and the capsule figure under three.js lamps. It draws the rebuilt kit
  ([src/kit-detail.ts](src/kit-detail.ts)) and the rebuilt player ([src/figure-detail.ts](src/figure-detail.ts)) now,
  in the show's own light and picture ([src/page-stage.ts](src/page-stage.ts), as the band page) under four plain
  lamps, the kit's small detail by the view. `&detail=0`: the kit as it was; `&people=0`: the drummer as they were;
  `&aa=0`: without the edge smoothing; `&seed=<n>`: another drummer (their build, hair and tones);
  `__drummer.shot(name)` saves the picture. Tests: [src/test-server.test.ts](src/test-server.test.ts) (the page's
  wiring, by its text). No shadows on this page or the band's (the show's alone).
- **Finishes by the kind of music** (2026-11-20; the owner's list: "finishes and fixing spikes and stuff";
  [src/finishes.ts](src/finishes.ts)). Every band, in every kind of song, played the one cherry-red kit and the one
  cherry sunburst guitar in the one set of T-shirts: what a metal band, a folk singer and a disco act were all handed.
  - **A finish** is the kit's lacquer, the guitar's face, the bass's body, each player's shirt and the band's
    trousers. Six of them: `cherry` (the look every show had), `black` (a piano-black kit, black guitars, black and
    charcoal shirts, black jeans), `natural` (a maple kit, a tobacco sunburst, a natural bass, the colours of earth),
    `white` (a white pearl kit, ivory guitars, pale shirts, light denim), `sparkle` (a silver glitter kit, a seafoam
    guitar, a pink bass, bold shirts) and `blue` (a deep blue lacquer, a blue burst).
  - **Which a song gets**: one of its family's, by its seed. The family is the planner's read of the tagger's tags,
    the one its palette starts from (`planner/src/library/palette.ts` `familyFor`): metal (blood) black four times in
    five, else cherry; the electric family (uv) black or blue; a dark folk-rock song (night-candle) natural, cherry
    or blue; a warm ballad (candle) natural or white; a dream white or blue; the hot family and the sand (hip-hop,
    disco, dance) sparkle most of the time. A rock song in those last two is no show band and takes black, cherry or
    blue (`ROCK`: the tagger's rock genres at 0.36 or more): the hot family holds pop-punk beside hip-hop, and the
    first table put Bring Me to Life, Move Along and Teenagers behind a glitter kit in pink and teal.
  - **Switch**: `?finish=<name>` draws any song in that finish; `?finish=cherry` (or `0`) as every show was.
  - The painters ([src/prop-textures.ts](src/prop-textures.ts)) paint a finish's colours where they had their own
    reds; `cherry` is those reds to the number, painted from the same draws, so a show in it is as it was.
  - **Not done**: the amps, the keyboards, the rug and the DJ's booth are the same in every finish; the band's and
    the drummer's pages draw cherry. How each finish looks is judged by eye, from one sheet of captures of the same
    shot in all six (rig/spike/finishes-all.png); none of them has been looked at over a whole song.
  - **Tests**: [src/finishes.test.ts](src/finishes.test.ts) (cherry is the look as built and the painters paint a
    finish's colours; every finish whole and told apart; a song's finish by its family and seed, a rock song's; the
    finish asked for on the address; the band's own trousers). Twenty-three deliberate breaks of this code each turned one of them red.
- **All of 2026-11-20's graphics together** (the shadows, the room, the cables against `shadows=0&room=0&cables=0`,
  both in the cherry finish; the headless bench, 1440p, the finest grid, in turn, two rounds; GPU a frame, mean):
  Sk8er Boi's singer's close shot 8.85 against 8.34 ms, its drummer's 7.07 against 5.83, its wide shot 8.07 against
  7.26: 0.85 ms more over the three. The frame's whole time 1.1 ms more, and its slowest frames (the 95th
  percentile, uncapped) 14.2, 10.6 and 13.9 ms where they were 11.2, 7.9 and 9.8: the six more draws of what casts,
  on the page's own thread. All under 16.7.
- **The test server** (2026-11-20, [scripts/test-server.mjs](scripts/test-server.mjs); `node rig/scripts/test-server.mjs`,
  port 5194): a second dev server of this checkout for looking at a change, or benching one (`RIG_URL`), without the
  owner's player running. The owner: "it seems like your test player can only load up the original 13 songs, not the
  full library? lets make sure that we have access to the full library in the test version too". The player's
  service at its start reads the import queue in the library's folder, marks a running import interrupted and stops
  its process, so a second server must never be given the real folder: this one is given a mirror of it in the OS's
  temp folder (the list of tracks and the playlists copied as they are, no queue, the maps through a link to the
  real folder, which the server only reads), and an import asked of it fails at once without running the analysis.
  A track imported since shows after it is started again.
- **The band spike** (2026-11-16, `/band.html`; any song of the player's library from its picker, Sk8er Boi by
  default; `?track=<slug>&t=<s>&mute=1&view=<name>`): the whole band on its stage set, playing along with the song's
  mix, to judge and edit the players up close before they go into the show. The owner asked, "should we do them all in
  a spike so we can more easily view and edit them?"
  - **The same set and marks as the show:** the planner's band for the song (`/api/generate`) and `src/stage.ts`. The
    page draws its own kit and the players hold their guitars, so those two are left out of the set.
  - **The players** (`src/performer.ts`, each pose a function of the song's time, so a seek is exact):
    - a guitarist or bassist holds the instrument across the body. Each note (a chord's notes one) is a stroke across
      the strings through the onset: down, or down and up in turns where the notes come within a quarter second; a
      bass's fingers always in turns. The fretting hand moves along the neck by pitch, sliding to the next note just
      before it.
    - keys, a two-tier synth (high notes on the upper tier) and a grand: each hand goes to its notes' keys (the low
      notes the left hand's) and presses from the onset while they sound, the body following the hands.
      **A part faster than a hand can follow (2026-11-18).** The owner, of the Seatbelts' Rain around bars 14 and 15:
      "the organ part is really fast and so the singer/keys is moving frantically". The analysis hears that organ as
      25 notes a second over five octaves (331 notes in bars 12 to 17), each hand chased every one and the body went
      with each move: the pelvis at 4 m/s, turning nine times a second, the right hand through 3 m of path a second.
      Now (`KEYS` in `src/performer.ts`): a hand's place for a note is the centre of its notes within 0.3 s either
      side, the nearer weighing more, so a note with none that near is still its own place, the hand over its key;
      among notes that close the hand covers eight semitones and stays where it is while the centre is inside them,
      the fingers doing the work (a trill, a flurry), and when the centre leaves it goes over evenly at 0.8 m/s at the
      most, no stop and go on every note; from a note apart it goes no further than 1.6 m/s reaches in the time (a
      leap too far lands short). In a run a synth's hand stays on its tier: it changes only where the time since its
      last note takes it there, only once the centre is three semitones past the split, and no sooner than half a
      second after its last change (a change in a 50 ms gap was 30 m/s). The hand stays down between notes closer
      than 0.2 s, each pressing less the sooner it follows the last. And the body goes with the hands' middle as it is
      over 0.6 s either side, not with each move. Rain's bars 12 to 17: the pelvis 13 cm/s at the most often (408),
      no turns, the hands through 0.24 and 0.15 m of path a second (1.11 and 3.16). Over the library's 28 keyboard
      players the pelvis at its 95th percentile went from 9 to 191 cm/s and now goes from 9 to 24 (Rain, The Phantom
      of the Opera and J-E-N-O-V-A the three worst before: 191, 143, 124). Notes apart are played as they were.
    - the singer leans into the mic through each sung phrase, a hand on it, and lifts the other on a long note.
    - a still song's singer at their instrument: at a grand's bench, or on a stool with the guitar across the lap, a
      boom at the mouth.
    - the DJ trades the hands between the decks and the mixer every two bars, nods hard, and pumps a fist in the loud
      stretches.
    - all of them bounce at the knees and nod on the beat, more in a louder song (the drummer's `feelOf`) and while
      their own part plays; nearly still where it rests.
  - **The drummer** is the drummer spike's physics body at its kit, drawn by the same figure (`src/figure-model.ts`,
    now shared with the drummer page).
  - **Views:** the whole band, front, above, the show's distance (the house's mid camera, without the crowd and the
    haze), each player up close, free.
  - **The same controls as the drummer page:** play, speed, flash the drums, mute, offset, song.
  - **Lit by plain stage lights**; the show's own light comes when the players move into the show.
  - **The owner's first look** (2026-11-16), and what changed:
    - "the right arm goes through the guitar and the left hand is behind the neck (true on bass too, and the bassists
      shirt clips through the bass too)": the instrument now hangs from the pelvis in front of the belly. The
      strumming elbow is drawn toward a point off the body's upper edge, so the forearm comes over it, and the fretting
      hand wraps the neck from below. Over a played stretch nothing goes into the body but the hand on the strings
      (1.3 cm): guitar, bass, and a seated guitar.
    - "when jumping up the neck for a single note, it definitely feels really fast and jerky": the fretting hand keeps
      a position (about four frets) while the notes fall in it. It moves to a note outside it at 1.4 m/s along the
      neck (0.1 to 0.4 s), arriving on the note; fast picking makes smaller strokes (to 0.4 of a full one).
    - "the singer's microphone is too high and clips into his forehead" and "for the piano, the mic is behind the
      head": every mic is aimed at a point before its player's mouth, measured on their poses (`stage.ts` `MIC`; the
      head stays 15 cm and more from it at the most they lean). The standing mic is lower and angled up at the mouth;
      a boom comes from the house's side.
    - the synth "a little jerky when going to the top keys": a keyboard hand glides between keys, and between the
      synth's tiers with a lift, at a hand's speed (up to 0.4 s).
    - the DJ's hands "sort of 'teleport'", "the head bob is too fast", a raised hand "only for about a single beat":
      the hands trade places in a one-beat glide with a lift. Every player's nod and bounce go every other beat where
      beats come faster than 0.42 s. In a loud stretch the DJ raises a fist for two bars in every eight, pumping on the
      beat.
    - "when the others are headbanging, the singer should move and headbang too, even if they aren't singing":
      everyone takes up the drummer's head-bang bursts, the singer a fifth of it at the mic. The singer grooves through
      a loud stretch between phrases.
  - **The owner's second look** (2026-11-16): "the guitar arm position looks okay now, but the bassist still looks a
    little off ... both guitar and bass could adjust their arm a little to have a better elbow angle", "sitting guitar
    right arm looks wonky", "a minor enhancement to the singer", Black Parade's missing piano, and the playback running
    past the song's end. What changed:
    - **The strumming arm:** the instrument hangs 4 cm lower, the hand rides 7.5 cm off the strings and a little up
      across them, and the elbow is drawn out toward the body's tail. Measured, standing, the elbow is 17 to 18 cm
      under the shoulder with the forearm 32 to 40 degrees off vertical (14 cm and 21 to 25 degrees before).
    - **Seated:** the elbow is 10 cm under the shoulder with the forearm at 55 degrees (it was 2 cm over the shoulder,
      at 19 degrees); the guitar stays on the thigh and clear of it.
    - **The singer's moves:** in a loud stretch the singer bounces 80 % more while singing. Each loud phrase wears a move
      in turn: both hands on the mic, leaning in; the free arm up in the air on a long note; the free hand out toward
      the house on a long note (a quiet phrase only the last). Sk8er Boi's 18 phrases: 3, 3 and 12.
    - **Black Parade's piano:** a named lane that plays a passage of eight bars in a row now gets its player
      (`planner/README.md`, "The band").
    - **The song's end:** playback stops there, and play there starts the song over (the drummer page too).
  - **The owner's third look** (2026-11-16): "the elbows all look great on the guitarists now"; the singer "seems to
    jump between the different stances relatively quickly" at Black Parade's bars 29 to 35; the keys' hands a little
    off the keyboard's ends; the passage rule wrong on four songs; and of the embellishments I suggested, "i like all of
    the embellishment ideas you suggested, just need to make sure that they are smooth and don't jerk around to fit
    them in". What changed:
    - **The singer's stances held:** phrases closer than 2 s are one block. The singer stays at the mic through a
      block, and it wears one move; a block under 2.5 s wears none. A raised or reaching arm stays out across long
      notes closer than 2.5 s, held 1.5 s at the least. It comes up over 0.8 s and down over 0.8 s on its own clock: a
      block opening on a held note had the arm rising with the walk to the mic, the hand at 4 m/s. Black Parade's bars
      28 to 36 were a 1.2 s phrase wearing one move and, 0.6 s on, a 9 s phrase wearing another, the arm up and down on
      each long note; they are one block now, the arm up once, the hands at 2.3 m/s at the most.
    - **The keys:** a hand's place is held 6 cm inside the keyboard's ends.
    - **The passage rule** counts a passage only where it is a part of its own (`planner/README.md`, "The band"):
      According to You and Midnight Runner lose their keys, Once Upon a Time and In This World their guitarist;
      Amaranth, Black Parade and How Does a Duck Know keep theirs.
    - **The embellishments**, each eased in and out, held a least time, its moments joined where close (`performer.ts`
      `STEP`, `NECK`, `JUMP`, `FACE`, `TILT`; the planner's `band.cues`):
      - **the solo step:** a guitarist, bassist or keyboard player with a solo or a lick walks 0.7 m toward the
        stage's middle and 0.4 m toward the house. The walk is two steps over 1.2 s, arriving as it starts, and back
        after it. Each foot lifts before it swings (no sliding) and the hips dip mid-walk (never both feet off the
        deck). Moments closer than 4 s are one stay; one under 2.5 s is not walked to. A solo in the catch-all lane
        goes to the synth, else the guitarist, the keys, the piano or the bass;
      - **the neck up:** at the end of a loud section (one 0.6 loud giving way to one 0.15 quieter, 20 s apart at the
        least), the neck swings up half a radian from the last chord in the 2.5 s before. It is held 0.2 s past the end
        and comes down over 0.8 s. The strumming arm keeps to the guitar's resting frame;
      - **the jump:** on a drop, and on a loud chorus out of a build (30 s apart at the least), everyone standing
        crouches, flies 20 cm for 0.4 s and lands; nobody seated, and not the drummer;
      - **the singer turning to the soloist:** through a solo of 3 s and more, the singer steps 0.3 m back from the mic.
        They turn toward the soloist (a radian at the most) over a second, and back 0.8 s before it ends;
      - **the stand tipped:** on a loud block's final note of 1.2 s and more, the singer takes the stand in both hands
        and tips it 0.1 rad toward the house about its foot, leaning after the mic. It goes over 0.8 s and back over
        0.6 s; an arm up comes down to the pole in one motion. That is 32 tips over 16 of the 36 sung songs.
    - On Sk8er Boi: the guitarist walks to the solo at 112 s, the singer steps back and turns a radian toward them, and
      the band jumps 20 cm on the drop at 164 s.
  - **The owner's fourth look** (2026-11-16): "definitely looking better, but in the section around 170-180s in sk8er
    boi, we can see the whole bands' heads jerking a little as if they aren't able to fully complete their animation
    before resetting. (this happens elsewhere too, but i suspect its the same thing)". It was the nod: every other beat
    where the beats come closer than 0.42 s, decided beat by beat. Sk8er Boi's beats there come 0.38 to 0.42 s apart,
    so the nod flipped between every beat and every other one, its phase jumping 6 cm in a frame, the whole band at
    once (they share the grid). What changed:
    - **The nodded beats are decided once** (`nodsOf`): the pace is the median beat over four beats either side;
      every other beat starts under 0.42 s, only on an even beat (the bar's first and third), and holds until the pace
      is 0.46 s and more. The nod runs from one nodded beat to the next, so a change of pace never cuts it short.
    - **Past the grid's ends** the beat and the nod carry on at the edge beat's length (a fixed phase there jumped
      where the grid starts and ends).
    - **The head-bang's burst** (`drummer.ts` `bangAt`, the drummer page's too) eases in and out instead of a straight
      fade.
    - Measured on a bassist over all 51 songs, every 10 ms: every song had a skip (the head's speed changing over
      0.3 m/s from one sample to the next), the worst 7.7 m/s; now 0.33 m/s at the most, the nod and the head-bang
      themselves. Sk8er Boi's 165 to 185 s, every 5 ms: 13 to 17 m/s before, 0.04 now.
  - **The owner's greenlights** (2026-11-16): asked "is there anyway that we attempt to determine if vocals are male or
    female?", then "if we can use something quick to determine the singer's gender, we could use that to basically
    decide if we want to swap the hair on the singer/band (and we could try body type, but i don't want to look silly
    to do it). also, if we get it wrong on hairstyle sometimes... that's fine"; and of my suggestions, twelve
    greenlit. What was built, each eased in and out, held a least time and spaced (the numbers are the constants in
    `src/performer.ts` and `src/drummer.ts`; the counts are over the library):
    - **The singer's hair by their voice:** the analysis's voice stage (`analysis/README.md`, schema 1.2) and the
      planner's member `voice`. The figure's hair is short (a cap), long (a fall to the shoulder blades) or tied (a
      tail), placed by the head's facing. A woman's voice is long (70 %) or tied; a man's short (80 %) or long; the
      rest of the band by the band's odds (short 65 %, long 25 %, tied 10 %). A woman's voice gets a slimmer build,
      drawn only (the chest 86 %, the belly 84 %, the arms 88 %; the joints where the pose puts them): `&build=0` is
      one build for all.
    - **A character for each player** (`characterOf`, from the show's seed and the role): the nod 0.7 to 1.35 times,
      the bounce 0.6 to 1.4, up to 50 ms behind the beat, one in three nodding on the backbeat where the nod goes
      every other beat, the stance 0.88 to 1.18 wide, the sway 0.5 to 1.6 over four or eight beats, a lean, a look.
    - **Weight shifts in a rest:** the hips 3.5 cm over one foot, then the other, the free hip lower, each held a
      third of a 6 to 11 s period.
    - **Glances:** at the drummer the bar before a section change (the head 1.1 rad at the most, a guitar's upper body
      0.4 more with the guitar, the legs where they stand), 10 s apart, a third let pass; the guitarist and the
      bassist at each other every 24 s or so, at once; never while singing.
    - **The power stance:** in a fast or frantic song's heaviest stretches (0.82 intense for 8 s and more), a
      guitarist or bassist steps each foot out (11 cm times their energy, one then the other, lifted), the hips 5 cm
      lower. Seven songs.
    - **The mic to the crowd:** in a loud chorus's rest of 2.6 s and more between sung blocks, or the rest its last
      line opens, 20 s apart and 6 s at the most: the hand to the mic in its clip, the mic out toward the house, the
      free arm up, the upper body turned to one side, and back before the voice. The stand is drawn without its mic;
      the mic is its own piece, in the clip or in the hand (`stage.ts` `micParts`). 19 times in 8 songs: choruses
      are mostly sung through.
    - **The wander:** through an instrumental of 9 s and more with no voice and no solo, six side-steps (step and
      close: the feet never cross) 1.3 m toward one side of the stage and back, in turn. 20 in 7 songs.
    - **The windmill:** a mid, fast or frantic song's standing guitarist, on a chord of two notes and more that rings
      a second with nothing after it for 1.2 s, the song loud: the arm round a circle through the strings on the
      chord, quickening into the hit, the elbow out; 3 a song at most, 30 s apart. 21.
    - **Meeting in the middle:** a mid, fast or frantic song's guitarist and bassist, at the longest unisons (12 s
      and more, two a song, 40 s apart, no solo or lick): a real walk (`pathAt`: footprints of half a metre at the
      most, each foot lifted as it moves, the body turning the way it goes and then to face the other) to 0.9 m from
      the middle, 0.8 m behind their marks, facing each other, back to back the next time; 10 s there, then back to
      their marks; a jump as they would set off, they go once it has landed. 21.
    - **Leaning back on a bend:** a note held 0.45 s and more in the top fifth of the player's solo: the body back,
      the neck up 0.3 rad, the head back; the three held longest in a solo. 48.
    - **The cymbal choke:** a crash the kit and the kick then leave alone a second and more (15 s apart): the left
      hand, on the crash's side, grabs its nearest edge 0.08 s after and holds it to 0.9 s (or before its next
      stroke), the stick hanging; the cymbal stops swinging. The physics body follows it; the drummer page too. 53.
    - **The keys' flourish:** the right hand's last chord before a section change (within 1.5 s of it, the hand free
      0.9 s after, 12 s apart): up 22 cm along an arc, out and back, and down for its next note. 26.
    - **The DJ's build and drop:** through a build a drop ends, the right hand turning the filter knob and the left
      rising over the build's last 60 %; on the drop both hands up (the right from 0.4 s before), pumping, down to
      the decks after. Sandstorm two, Becoming Insane three, Children one.
  - **The owner's sixth look** (2026-11-16): "at rooster 300s is exactly when the vocals pause, so there's no vocals
    there, same with hells bells, so the mic to the crowd is late?"; "in rooster, the singer just shuffles over to
    stage right and stands there motionless until coming back"; "the build and drop was good, but i think if we could
    have them jump on the beat more than once, maybe for a bar or two on the beat, that would be cool"; and "the
    walking across the stage for the meet in the middle is really stiff". What changed (the entries above as built
    first; `src/performer.ts` has the constants as they are now):
    - **The mic to the crowd is the crowd's line:** a sung phrase of 1.2 to 6 s in a chorus after the song's first
      (the crowd knows it by then), with 0.8 s free before and after it. The hand goes to the mic as the line before
      ends, carries it out in the rest, holds it to the house through the line (the record's voice is the crowd
      singing), and puts it back after. That line is out of the singer's sung blocks, so they don't lean into the mic
      for it. 21 times in 12 songs (Hells Bells at 177 s).
    - **The walk** (`pathAt`, both meeting in the middle and the wander): it was stiff because the body went only
      while a foot swung, the steps were short and quick (0.38 m), and the walk back ran the walk there backwards.
      Now the body goes steadily, midway between the feet as each lands. Steps are about 0.55 m, each foot lifted
      9 cm with the heel up. The hips bob 2 cm (lowest as a foot lands) and sway 3 cm over the standing foot, the
      knees bend a little, the body leans into the walk, and the shoulders turn against the stepping leg. The steps
      and the body ease in and out together, the walk back goes forward (a route of legs: `routeAt`), and a turn on
      the spot steps round.
    - **The wander** walks rather than side-steps. It arrives turned toward the bandmate on that side, grooving with
      the band. Where the stay is 5 s and more it turns to the house halfway (stepping round) and pumps a fist on the
      beat where the song is 0.6 intense, then walks back.
    - **The DJ hops on the beat** from the drop for two bars (eight beats): 12 cm up mid-beat, landing on each beat,
      7 cm deep. A drop the DJ hops on is no single jump.
  - **The owner's seventh look** (2026-11-16): of the wander, "he moves to stage right, stands there, and then very
    slowly moves his arm up once. i'm thinking that maybe for the wander, it should be that he wanders between a few
    fixed points on the stage, staying at each for a few beats and then moving to the next ... with a return to home
    that always has enough time to get back. and it'll be more important to get back early than miss it"; and "on a
    still song like someone like you, i think we should have the head bobbing be smaller". What changed:
    - **The wander tours the stage's spots** in turn: beside the bandmate on that side (turned to them), the front
      (either side of the wedge, facing the house), by the drummer (in front of the kit or its riser, turned to it;
      not while the guitarist and the bassist meet in the middle), then the other side's front and bandmate. It
      stays eight beats at each (3 s at the least) and walks between them with the arms swinging. At the front and by
      the drummer the singer does something, decided once for the stay: a fist pumping on the beat where the song is
      0.6 intense, else the arms open to the house. The slow arm before was the fist's weight following the song's
      intensity. A stay is planned only where the walk home after it still ends 1.5 s before the instrumental does.
      Rooster: beside the guitarist at 161 s, the front at 169 s, the drummer at 180 s, home at 189.9 s, the
      instrumental ending at 194 s. No wander on a still song.
    - **A still song's nod** while singing is at 45 % of its size (no damping where the voice rests).
  - **Tests:** `src/performer.test.ts` covers:
    - the stroke through each onset and in turns;
    - the fret position and its move, at a hand's speed;
    - the instrument clear of the arms and the torso;
    - a keyboard hand on its key and pressed, and the synth's tiers;
    - the pianist seated;
    - each singer's mic before the mouth and clear of the head;
    - the singer's lean, hands and groove, and the loud phrases' moves and bounce;
    - the strumming arm's look (the elbow under the shoulder, the forearm off vertical) and a seated guitar clear of
      the thighs;
    - the DJ's hands, raise and nod;
    - the head-bangs;
    - the groove on the beat and still in a rest;
    - every player of the repo's songs' bands whole over half a minute;
    - a keyboard hand on the keyboard at its ends;
    - the singer's stances held: blocks, one move a block, the arm up once across close long notes, the hands at a
      person's speed;
    - the solo step (no sliding, a foot always on the deck, the step clear of the gear on every class), the neck up
      (the strumming arm still), the jump, the singer through a solo, and the stand tipped (the arm down to it once);
    - the nod through a pace wavering about the 0.42 s line, a stray long beat, a slow stretch and back: every other
      beat held, every beat when slow, back on an even beat, and the head never skipping from before the grid to after
      it; the head-bang's burst eased;
    - the character (the same seed the same, its ranges, the hair by the voice, the lag, the backbeat, the stance);
      the weight shift (the feet where they stand, slow, none while playing); the glances (the turn, the strumming
      hand on the strings, the feet still, at each other at once, never while singing); the power stance (no
      sliding, back after, not on a short stretch or a mid song);
    - the mic to the crowd (in the hand at its back, out to the house, never a jump between the clip and the hand,
      the hands at a person's speed, not quiet, outside a chorus or short, capped and spaced); the wander (no
      sliding, the feet never crossing, a foot on the deck, the hands with the body, not through a solo or the voice);
    - the windmill (over the top, through the strings on the chord, clear of the body, back to strumming, the gates);
      the walk (`pathAt`: no sliding, a foot on the deck, the pelvis between the feet, turned the way it goes and to
      the other); meeting in the middle (face to face, back to back, the strumming hand on the strings all the way,
      held 10 s, not on a slow song or through a solo, after a jump); the bend; the keys' flourish; the DJ's build and
      drop. `src/drummer-physics.test.ts`: the choke (the hand at the edge, the cymbal still, let go in time, the
      body without a jolt, not where the kit plays on).

    `src/stage.test.ts` checks each mic at its singer's mouth. In a scratch copy, each mutation went red on the test
    meant for it: 15 for the first build, 15 for the owner's first notes, 11 for the second, 22 for the third (the
    planner's passage rule and cues among them), 7 for the fourth, 54 for the greenlights (the planner's voice and
    cues and the analysis's voice stage among them; three survived the first run and the tests were made to catch
    them: the glances' spacing, a flourish far from its change, no hands up without a drop), 14 for the sixth look
    (the crowd's line, the walk, the wander, the hops), 8 for the seventh (the tour, its gestures, the arms' swing,
    the walk home in good time, the still nod).
- **The stage set** (2026-11-16, on a branch for the owner's eye; `src/stage.ts`): a generated show's band
  (`planner/README.md`, "The band") drawn on the stage in the show's own light (the owner: "lets just do the show's
  light to start"). Everything is lit by the rig's beams, as the floor is, and darker than the floor, so it reads as
  dark shapes catching the spots.
  - **The platforms:** a small platform, half a metre high (13.6 m by 6.2; a still song's one player 7.2 m by 4.8); on
    a fast or frantic song the drums on a riser 1.1 m high behind it, over its back; on an electronic song a DJ booth
    on a riser a metre high, its face to the house (dark: the LED panel the owner asked for as a stretch goal comes
    later), two players, a mixer and a laptop on it, a booth monitor either side.
  - **Each player's gear at their mark:** the singer's mic and wedge front and centre; guitar and bass either side,
    their instruments on stands this round, their amps behind them; keys back left, a synth (two tiers) back right; a
    slow song's grand side-on to the house, its lid open toward it; a still singer at a grand or on a stool with a guitar
    and a boom (where a keyboard stands among other players was gone over on 2026-11-20: "A keyboard among other
    players", above); the kit as the drummer spike draws it (`src/kit-model.ts`, now shared with the spike page).
  - **The backline by class:** combos on a slow song, half-stacks and a bass rig on mid, full stacks on fast, two a
    player and walls of cabinets either side on frantic; on fast and frantic a line array flown either side outside the
    portal and stacks of subs at the stage's sides.
  - **Clear of the rig:** behind the floor lasers and the laser bar, in front of the deck-floor spots at the wall's
    foot, inside the portal.
  - **Drawn as one merged mesh a material** (13 meshes and about 6,100 triangles at the most, a frantic band). The headless bench at 1440p: Sk8er Boi's
    busiest passage at 6.57 ms of GPU a frame with the set and 6.48 without (the render pass 1.74 and 1.65); Becoming
    Insane 6.77 and 6.55, within the bench's spread; against the 12 ms budget.
  - **From the house cameras** the crowd's heads hide the platform's front edge and the wedges (the house has no raised
    stage), while the riser, the kit, the amps and the players to come stand above them.
  - **Switch:** `?band=0` leaves the stage bare.
  - **Tests:** `src/stage.test.ts` (over every class and line-up and the repo's songs: each piece on the deck under it,
    inside the stage and clear of the rig's fixtures, none in another, every player's mark free and on a deck, the gear
    by class, the merged meshes); 21 mutations in a scratch copy (with the planner's band), each red on a test meant
    for it.
  - **The players on it** (2026-11-16; the owner, after the band spike's seventh look: "lets get that fixed up and then
    we can test out getting it back into the main scene"). The band spike's band plays on the show's set:
    - **One band for both:** `src/band-rig.ts` (`BandRig`) holds each player's figure, the held guitars, the singer's
      stand and mic, and the drummer's physics body at the kit, all posed by the song's time. The spike draws it in its
      studio lights; the show draws it in the beams' own light (`RigScene.bandMaterials`: one material a colour, each
      colour's albedo at 85 %, a little darker than the gear).
    - **The still set** leaves out the pieces the band draws as they move (`MOVING`: the kit, the guitars on their
      stands, the singer's stand).
    - **Switches:** `?players=0` is the set alone, as before; `?band=0` the bare stage. (The player's compare switch was
      As built / Players: off; it is the camera's now, below.)
    - **The cost**, on the headless bench at 1440p, the busiest passage, players on against off: Sk8er Boi 6.59 / 7.11
      ms of GPU (avg / p95) against 6.40 / 7.06, Amaranth (five players) 7.28 / 7.61 against 7.02 / 7.21, under the
      12 ms budget. The page's own frame on Sk8er Boi: 8.62 / 14.20 ms against 8.44 / 10.20 (one run each; the p95 to
      look at again).
    - **From the house cameras** (22 to 32 m back) the band is small behind the crowd; the closer band shots are the
      next step.
    - **Tests:** `src/band-rig.test.ts` (built from Sk8er Boi's band and Sandstorm's DJ, every player and the drummer
      posed over the song, the moving pieces not drawn still too); `src/stage.test.ts` checks the page builds the
      players only on the switch.
  - **The band's shots and its spots** (2026-11-16, on a branch for the owner's eye; the planner's half in
    `planner/README.md`, "The camera"). The owner: "lets go ahead and add all of those new shots, but lets mostly focus
    on the lightshow ... i think we should probably add some spots that are specifically for the band/dj", the closest
    shots 15 % of the time at the most and wide 40 % at the least.
    - **The house's band angles** (`scenes/house.json` `cameras`): `band-left` and `band-right`, the whole band
      three-quarter from 7.5 m either side of the axis, 8.5 m out; `pit`, from the barricade looking up at the stage;
      `reverse`, over the kit and out to the crowd; `wing-left` and `wing-right`, from the stage's side at the players'
      height, across the band to the room. The side and aerial shots, defined and never cued before, take turns with the
      middle one (the owner: "i think the side and aerial shots with all the changes will read better now as well").
    - **The close shots** (`src/band-cameras.ts` `closeCameras(set, fallback)`): `close-<role>` for each player, placed
      from the player's mark on the show's set, a medium shot from the knees up 5 to 9 m off: the soloist from the
      house's side of the mark, three-quarter (the mirror image right of centre), the singer a little off the axis, the
      drummer from above and in front of the kit, the DJ over the booth, a pianist from the side they face. The page
      places them before the show reads its cues (the house's middle shot where a player is not on the stage, or with
      `?band=0`), and the show builder places any a sheet names from the sheet's band itself (`src/cues.ts`), so a judge
      script or a test builds the same show.
    - **The band's follow spots** (`src/band-spots.ts`, the house's `band-spot` row: seven hanging spots between
      house-a's heads on the first house truss, 13.55 m up, 13 m out): the rig's to drive and never a sheet's (the
      cluster is `own`: no selector group, class or role takes it, `scenes/README.md`). Each takes a player, the nearest
      along the row in the stage's order so no two beams cross, and follows the player's chest as the band rig poses it
      (`BandRig.where`: the soloist stepping forward, the singer's wander), a 7-degree warm white. Its level: 0.22 while
      the song plays, 0.75 on the camera's close shot of that player and through their solo (up 0.6 s before, down
      over 1.2 s after), dimmed with the room (the summed levels of the show's own pairs, the strobes and blinders aside:
      full from 0.8), so a blackout stays black; a close shot's player keeps 60 % of the lead through one. From the house
      cameras they are a faint warm shaft and a pool round each player under the show's own light; the DJ, dark in the
      beams before, now reads at the booth.
    - **The sheet's band light** (2026-11-22; the owner: "i'm running into a lot of dark points with the band in newly
      imported songs, where having them lit would be a good accent for the more subtle moments"; the planner's
      `rules/band-light.ts`, its README's "The band's light"). Where a sheet has a `band_light` (`CueSheet.band_light`,
      read into `Show.bandLight` by `bandLightOf` in `src/cues.ts`: a level and a colour track, faded over each cue's
      beats, the accents' spans, the breaths as a `DipTrack`), the sheet gives every spot its level and colour and the
      room no longer dims them; its darks do (a black look 0, a breath its dip; a close shot's player still keeps 60 % of
      the lead through the black). On top, per player (`BandSpots.level`): the close shot and the solo to the lead as
      before; the singer's lines (the voice's notes joined over gaps under 1.5 s, `linesOf`) to 0.6, up over 0.3 s and
      down over 1 s; in a `flash` span a flash on the player's own hits that stand out of the part (`accentHits`: a hit
      0.3 s after the part's last, or louder than three quarters of the part's, never two nearer than 0.3 s; the
      drummer's from the snare, toms and cymbals, `playerLanes`), `depth` x the hit's strength of the way to full,
      falling away over 0.22 s; the singer takes none (steady on a line); in a `strobe` span each hit (never two nearer
      than 1/12 s; the singer's from the snare) full and white for 50 ms, the spot at a quarter of its level between.
      `&bandlight=0` asks the planner for none: the spots as before. Tests: `src/band-spots.test.ts` (the level in a
      dark room as in a lit one, the black, the breath, the colour, the lead; the flash, its fall and its hits; the
      strobe, its spacing and its floor; the singer's line; a generated sheet's band light on the grid).
    - **Switch:** `?shots=0` asks the planner for the camera as before (`--no-shots`) and leaves the band's spots dark.
      The player's compare switch was As built / Camera: before until the long holds' (below).
    - **The cost**, on the headless bench at 1440p, each song's busiest passage, as built against `?shots=0` (GPU avg /
      p95, ms): Sk8er Boi 6.73 / 7.35 against 6.56 / 7.13, Sandstorm 6.71 / 7.36 against 6.62 / 7.19, Amaranth 6.98 /
      7.35 against 7.04 / 7.36; the seven spots about 0.2 ms of the haze's compute; under the 12 ms budget. The bench's
      CPU frame on Sk8er Boi 7.98 / 10.00 against 7.80 / 9.90.
    - **Tests:** `src/band-spots.test.ts` (each close shot frames its player from in front at a medium distance, from its
      own side, the middle shot without a band; the spots in the stage's order, none crossing; a beam through the point
      it is aimed at, the mirror frames too; the leads from the close shots and the solos; Sk8er Boi played through:
      every spot on its player's chest, its level, dim with the room, dark in a blackout, a close shot's player kept
      lit, the soloist up full); `src/scene-loader.test.ts` and `src/cues.test.ts` count the house's seven new heads and
      cameras; the generated shows play with no warning (their close shots placed from the sheet's band). In a scratch
      worktree 31 mutations (the planner's and the rig's), each red on the test meant for it.
  - **The band stops the lasers** (2026-11-16, on the same branch; the owner, of a fan from the roof running through
    the DJ booth to the floor: "i think it would look good to just give the band and all equipment clipping, so that
    the lasers hit them, like the crowd"). `src/band-solids.ts`: the stage set records each solid part as it builds it
    (`setSolids`: a box in the part's own frame, the platform and the risers, the booth, the amps, stacks, cabinets and
    subs, the flown PA, the keyboards, the grand, the kit's drums and cymbals; the stands' thin rods, the mics and the
    guitars on their stands pass, `PASSED`), and each player's body is ten capsules from their pose each frame
    (`BandRig.bodies`: the torso, the head, the arms and the legs, the drummer at the kit). `rig.ts` `beamEnd` ends a
    beam on the first it meets (`surface: "band"`), so a laser's line and its glow in the haze stop there, and a lit
    beam lands there with its dot, as on the crowd (`beams.ts`). `?clip=0` lets the beams through.
    - **What changes:** over the 51 songs, the band now stops up to 11 % of a song's lit laser beams (Moby's Extreme
      Ways; under 5 % on 36 songs, 3.4 % on average), every one of them a beam that ran through the set to the floor under it, none
      one that had reached the crowd; the house's lasers aimed at the stage (12 % of theirs), the centre row (16 %) and
      the pillars (6 %).
    - **The cost** on the CPU, the beams' ends a frame over each song's busiest stretch for the band: Sandstorm (209
      lit beams) 0.17 ms without, 0.21 with (p95 0.29 / 0.36), Sk8er Boi 0.14 / 0.19, Extreme Ways 0.04 / 0.07.
    - **Tests:** `src/band-solids.test.ts` (a box in its own frame, its face and normal, a ray leaving it, a rod passed,
      a ray from inside the set's bounds; a capsule's side and ends; the booth's top, the deck and a cabinet's front on
      the repo's songs, the rig's beam end on them and a scene's load clearing them; the singer's head and the deck
      beside; Sandstorm's fan onto the DJ landing where it ends; the page's switch); 10 mutations in a scratch worktree,
      each red on the test meant for it.
  - **The DJ booth's screen and its gear lit** (2026-11-16, on `claude/booth-screen` for the owner's eye; built while
    the dev server was down, then looked at and benched once it was up: "go ahead and spin up the dev server and do the
    test"). The stage spec's stretch goal ("a small LED screen in the
    front of it that plays complimentary visuals to the big one") and the owner's note ("LED lights on the turntables");
    of eight looks mocked up, "all of them in rotation, measure the room feed first".
    - **The screen** (`src/booth-screen.ts`): a 96 x 36 LED panel on the booth's face (2.3 x 0.85 m, 4 mm in front of
      its dark face), drawn each frame on a canvas in the big wall's colour, at the wall's level and never under 0.18
      while the song plays, each LED a dot like the wall's (`RigScene.boothScreenMaterial`). Its looks: `deck` (the
      DJ's own screen: the mix and the drums scrolling past a playhead, the beats, a marker riding in to the next
      section), `other` (a part the big wall is not following, as a piano roll, the kick and the snare on its edges),
      `fold` (the wall's live picture folded six ways), `life` (kick life: kicks seed cells, snares sweep a row),
      `countdown` (a build's: the fill as it runs, its last four bars counted down, the beat doubling in its last two),
      `echo` (the wall's picture a bar late, whitened), `title` (the track's title stepping in a letter a beat), and
      `room` (the room feed, below). Every drop flashes it white for a beat and fades it over the next one and a half.
    - **Which look where** (`boothLooks`, by the sheet's sections): a build its countdown, a drop the room feed, the fold
      or kick life, a verse or a breakdown the deck, the other half or the echo, the first and the last section the
      title, the rest any; never one look two sections running (a section under two bars keeps the look before it), the
      least worn first, the show's seed choosing among equals. All seven (the room feed aside) come round on the repo's
      three DJ songs.
    - **The gear** (`src/booth-decks.ts`): a ring of 24 LEDs round each platter, one chasing round at 33 1/3 with a
      short tail, the whole ring flashing on each kick; the mixer's two eight-segment meters (green, amber, red: the
      song's loudness, the drums' envelope); four pads by two on each deck, each lit by a lane's hits (kick, snare,
      hats, toms; cymbals, bass, the catch-all, the voice); the laptop's screen toward the DJ, the mix scrolling past a
      playhead. The rings and pads in the wall's colour, the gear dark before the song.
    - **The room feed** (`src/room-feed.ts`): the room from over the kit (the house's `reverse` shot) rendered into a
      96 x 36 target, the screen showing it on its `room` look, drawn only while that look shows; the trusses' lenses a
      row of bright dots along the top, the crowd a band across the middle; no haze (the froxel pass is the main
      camera's). The screen is hidden while the feed renders (it would read its own target). On by default since its
      bench; `?roomfeed=0` leaves the look out, `?roomfeed=2` draws the lasers into it too (their lines are thinner
      than its LEDs), `&feedevery=n` every nth frame, `&feedflip=1` turns its rows over (not needed on this card).
    - **The bench** (1440p, the three DJ songs' busiest passages, the feed drawn every frame for the worst of it): the
      GPU's render pass on Becoming Insane 1.75 ms with the screen and gear off, 1.88 as built, 1.98 with the room feed,
      2.02 with its lasers; GPU p95 7.3 to 10.5 ms over the passes, the spread the same without any of it (Children's
      p95 moved 7.3 to 10.5 by itself); under the 12 ms budget.
    - **The first look in the show** found and fixed: a title wider than the panel lost its first letters off the left
      (`titleX`: from the left edge, sliding once its newest letter reaches the right); kick life too sparse (two
      clusters of five by five a kick, two steps a beat, dying cells glowing out); the echo washed the whole panel pale
      (each lit LED drawn halfway to white by its own brightness, the dark kept dark); the fold black where the wall's
      rays filled its middle (it folds the wall shrunk to the panel, from a window round its middle, drawn twice over;
      and its mirrored wedges now turn on to the next sector: they fell back over the wedge before, half the circle
      dark); the gear's LEDs grey in the follow spot's pool on the table (brighter lit, darker unlit, a longer tail).
    - **Debugging:** `__rig.booth()` (the look showing, the feed, whether the wall handed over a frame) and
      `__rig.boothFrames()` (the booth's canvas and the wall's).
    - **Switch:** `?booth=0` leaves the screen and the gear dark.
    - **Tests:** `src/booth.test.ts` (the looks by section, the ends, a short section, the seed, no look twice running
      over a run of verses, every look in rotation on the repo's DJ songs, the room feed only where on; the countdown and
      the flash; kick life's steps; the other half's lane; the gear's LEDs on the table, dark before the song, the ring
      turning at 33 1/3 and flashing on a kick, a pad on its hit, the meters by the loudness; the page's wiring); 17
      mutations in a scratch worktree, each red on the test meant for it (two survived the first run, and the test
      gained a song with no intro or outro and a run of verses).
- **The drummer spike** (2026-11-16, `/drummer.html`; any song of the player's library from its picker, Rebel Yell by
  default; `&t=<s>&mute=1` still work): one drummer at a kit on a small riser, playing the song's kit lanes in time with
  its mix (the owner: "i'm thinking we do the drummer spike first ... pick a song with a prominent drum kit part"), lit
  by a key and a rim light only (until 2026-11-20: it draws the show's rebuilt kit and drummer in the show's own
  light now, see "The drummer's page draws the show's drummer"). The motion is `src/drummer.ts`, without a renderer: each kit hit is given a piece and
  a hand (the hi-hat right, the snare left, a crash taking the right hand from the hi-hat, a tom run round the kit high
  to low with the hands taking turns); each stick tip lands on its piece at the hit's time exactly, lifting out of the
  last hit by the next stroke's velocity (held low where the gap is short) and accelerating down into it. The owner's
  first look: "honestly, the timing is pretty good. just need to make some fixes to the angles and design". So the
  stick is held nearly flat, from the hand toward the drum and in toward the kit's middle (the two sticks a V), a stroke
  the wrist turning it up with the forearm carrying a third of the lift; the toms sit high over the kick and every head
  turns toward the drummer; the knees bend out round the snare; and the body has weight (`Weight`: the elbows, the
  shoulders, the torso and the head on springs, a hard hit pulling its shoulder down, the hands still where the playing
  puts them). The right foot works the kick pedal and its beater, the cymbals sway, the head nods on the backbeat.
  A cymbal is struck at its edge with the stick loose and the hand low (the owner: "he wouldn't raise it so high to
  poke down at the crash"); the left foot works the hi-hat pedal on one hit in four.
  **The physics body** (`src/drummer-physics.ts`; the owner: "do you think you can build a whole physics movement model
  that is actually kind of like how someone would move to play drums? (and even have increased range and velocity for
  songs that are louder or faster)", then "yeah, lets do it, and lets just start with one style"): the upper body is
  point masses at its joints (a seated drummer's share of 75 kg) on rigid bones, pulled toward the plan by muscles, each
  with its own stiffness and damping, solved 480 times a second; the elbow pulled toward where the plan has it a little
  later, so a big stroke whips; the stick tip's pull hard over the last 30 ms before its hit (longer for a long reach)
  and pinned on it, so the timing holds, then the tip bouncing off the head it struck; the chest, the neck and the head
  taking the recoil. **The feel** (`feelOf`): a bar's intensity from the mix's loudness within the song's range and the
  kit's density, scaling the strokes' lift, the lean, the nod and heel-up kicks; and head-banging in bursts on a loud
  stretch or a machine-gun run of the snare and toms, 7 s at the most with 12 s between, the head down on the beat and
  on every other beat past 2.4 a second (the owner: "on loudness or fast machine gun hits ... but not for too long").
  Measured on Rebel Yell and One: every stick on its mark at its hit, 95 % of them a step before it within 7 mm on
  their own, the bones within a millimetre, the fastest mass 7 to 10 m/s, every tip bouncing. The owner's look at it:
  "the snare hits at the right time, but the bounce is off and it feels stiff and pulled", "the legs are completely
  stiff", the cymbal arm "a little stiff", "the sticks move a little faster if they can rotate in the hand slightly";
  so after a hit the stick flies free off the head a moment before the hand catches it; the hand stays loose into a
  hit (firming only for a reach of 20 cm and more) and the stick pivots and slides 2.5 cm in the grip, more of a stroke
  the stick's turn than the arm's; softer elbows and shoulders; the legs are in the physics too, lifting before a kick
  (more the harder the song) and driving into it, the pedal springing the foot back and the knee bouncing (the left on
  its hi-hat presses); a stick tip or a foot moves no faster than 15 m/s (a reach it cannot make lands a few
  milliseconds late), and a crash a tenth of a second after the right hand's hi-hat is the left hand's (that reach had
  spiked to 58 m/s); a machine-gun run of the snare and toms with no hi-hat or cymbal under it is played with the
  hands taking turns (the owner: "if there is machine gun snares or toms with no cymbals, it would be cool to do it
  with both hands alternating"; One's at 5:29 and 5:42). Then "it's overall feeling pretty good at this point. the only
  thing is that it feels like the snare hit goes down slower than it comes back up": a stroke now hangs at its top and
  comes down over the last quarter of the gap, its height going as 1 - w^2.5, about twice as fast into the hit, the
  drums a little less bouncy; a stick tip or a foot up to 18 m/s. And "in and around bar 11-14 on according to you, the
  snare and cymbal kinds of drift out, even though they're still in the track": the analysis had judged bars 12 and 13
  (0-based) a "pulse without kit" and dropped their hits, the drums stem there at -23 dB as round them; the drummer
  carries the groove through such a gap, each bar played as the bar or two before it, and the info line says "groove
  carried". The light show reads its lanes the same way now (the planner's `carryKit`: `planner/README.md`, "The kit
  carried through the analysis's gaps"). The page's **motion**
  switch plays the plan with its springs as before, for a comparison; pausing holds where it is (it jumped back to
  where the playing had started). Then "after striking with a stick and getting the bounce, the arms sort of like...
  jitter to a stop. it makes the playing look like there's a quiver through it": the muscles were springs damped only
  against the room, a hand ringing at 6 Hz at under a tenth of critical (over 30 s of Sk8er Boi the left hand rose and
  fell 7.2 times a second to the plan's 3.0; after a lone hit it swung a couple of centimetres either way for half a
  second); now the shoulders, elbows, hands and sticks are damped at 0.7 of critical on how they move against where
  the plan is going (`PHYS.settle`), so they settle onto the plan rather than ring round it: each turns about as often
  as the plan does, the hand riding a few millimetres under it, steady, with the arm's weight; not a stick flying free
  off a hit, easing in as its pull does, so the rebound stays (10.4 cm in 80 ms on Rebel Yell, 11.0 before).
  Then, 2026-11-18, "the drummers feet still have that 'too much bounce' effect, like a spring": the toe was a
  half-kilo mass of its own on the foot's rigid bone, so the heel's lift dragged it off the footboard and a pedal
  spring sent it up again on every kick (over 30 s of Sk8er Boi the right toe rose and fell 15.8 times a second to the
  plan's 4.5, through 16 cm where the footboard travels 4, up to 8 cm under where the pedal is drawn), and the legs
  had none of the arms' damping. Now each foot is planted on its pedal: the toe is where the plan has the footboard,
  the heel lifts about it and comes down no lower than the pedal's heel plate (`PHYS.heel`), the ankle and the knee
  settle onto the plan as the arms do (`PHYS.settle`), and the pedal's spring is gone. The toe turns as the plan does
  and is never off it; after a lone kick the heel and the knee go up and come down once (four turns before); the
  heel still lifts between kicks (6.8 cm on Sk8er Boi) and the knee with it (5.5 cm).
  Views: three-quarter, front, side, above, the show's distance, free; half and quarter speed; the hits flashed; an
  offset for the timing. Tests: `src/drummer.test.ts` (the hands, the stroke, the reach, the pedal, the stick's hold,
  the cymbals, the hi-hat foot, the weight, Sk8er Boi's kit whole) and `src/drummer-physics.test.ts` (the intensity, the
  head-banging bursts, and the body over Sk8er Boi: on its marks, arriving on its own, the bones, the speed, the
  bounce, the elbows' lag, a seek, the stick's slide, the legs, no runaway speed on One, Becoming Insane and Sandstorm,
  the alternating hands, the quick strike, the arms settling rather than quivering, the feet planted on their
  pedals); 28 mutations in a scratch copy, each red on the test meant for it, and three more for the feet.
- **As built / Singer shot: off** (2026-12-04, while the owner judges the singer's shot: `planner/README.md`, "The
  singer's own shot"): the button beside the seed, or **O**, plays the same song and seed with the band's shots by
  their ranks alone (`&singershot=0`). The burst's, the button before it, is `&burst=0` on the rig page.
- **As built / Burst: off** (2026-12-03, the button's until the singer's shot: `planner/README.md`, "The band's
  burst"): the button beside the seed, or **O**, played the same song and seed with every short voiceless stretch of a
  sung song a breakdown however loud, as before (`&burst=0`). The ending's, the button before it, is `&ending=0` on
  the rig page.
- **As built / Ending: off** (2026-12-03, the button's until the burst: `planner/README.md`, "A song that builds to its
  end"): the button beside the seed, or **O**, played the same song and seed with a climb into a louder end read in
  pieces and the last chorus crowned, as before (`&ending=0`). The sung opening's, the button before it, is
  `&singer=0` on the rig page.
- **As built / Sung opening: off** (2026-12-03, the button's until the ending: `planner/README.md`, "The singer over
  the drums starts the song"): the button beside the seed, or **O**, played the same song and seed with the voice over
  the drums before the band's arrival read as the intro, as before (`&singer=0`). The held breaks', the button before
  it, are `&held=0` on the rig page.
- **As built / Held breaks: off** (2026-11-29, the button's until 2026-12-03: `planner/README.md`, "A break the music
  holds through"): the button beside the seed, or **O**, played the same song and seed with every break the reading
  makes dark as before, a breath or a glimmer where the music plays on (`&held=0`). The toms', the button before it,
  are `&drums=0` on the rig page.
- **As built / Tom grooves: off** (2026-11-28, the button's until 2026-11-29: `planner/README.md`, "The toms where
  they carry the groove"): the button beside the seed, or **O**, played the same song and seed with the show on the
  kick alone where the toms carry the groove (`&drums=0`). The band's spots, the button before it, are `&bandlight=0`
  on the rig page.
- **As built / Hand-over: off / Stand-ins: off / Both: before** (2026-11-21, late, while the owner judges the lead
  handed over and the stand-ins: `planner/README.md`, "The lead handed over" and "Stand-ins"): the button beside the seed,
  or **O**, goes round four places: as built, `&handover=0` (one lead for the whole song), `&rests=0` (lights dark or
  still through their part's rests), and both.
- **As built / Stand-ins: before** (2026-11-21, later in the evening, while the owner judged the stand-ins:
  `planner/README.md`, "Stand-ins"): the button beside the seed, or **O**, plays the same song and seed with every light
  that follows a part dark or still through its rests (`&rests=0`). The picking's word is still on the rig page.
- **As built / Picking: before** (2026-11-21, the evening, while the owner judged a guitar's picking:
  `planner/README.md`, "A guitar's picking"): the button beside the seed, or **O**, plays the same song and seed with a
  picked guitar's stacks played whole (`&picking=0`: a line on a stack's top note, keys on every note of it). The
  camera's words from earlier that day are still on the rig page (`&returns=0&travel=0&reveal=0&snap=0&corners=0&glimpses=0`).
- **As built / Notes: before, and a move at a time** (2026-11-21, while the owner judges the motion pass: how a
  part's notes move on the lasers, `planner/README.md`, "The motion pass: how the notes move"): the button beside
  the seed, or **O**, goes round ten places, each the same song and seed: as built; the whole pass off ("Notes:
  before"); and one move off at a time: "Voice line: before" (`&voiceline=0`: a beam a note that fades, the row one
  keyboard), "Melody steps: before" (`&contour=0`: the stepping beam in its fixed order), "Phrases: before"
  (`&phrases=0`: the playing changes projector on a count), "Deck steps: before" (`&stepline=0`: a step on every
  note of a fast lead on every projector), "Glide: before" (`&lean=0`: the heads toward the coming two beats at
  one speed), "Bloom, halo: before" (`&petals=0&breath=0`), "Ghost notes: before" (`&heard=0`: every transcribed
  note played, the short weak ones inside another note's sounding too; the owner's note on Rain's first twenty
  bars), "Slide: off" (`&slide=0`: every note of a line on its own beam, a small step as a leap). The planner's
  words: each place is written again.
- **As built / Crowd, club: before** (2026-11-20, the button's until 2026-11-21; while the owner judged the crowd's trial, the club, the
  wardrobe, the DJ riser's strip, the band's light held and three of the graphics' leftovers): the button beside
  the seed, or **O**, plays the same song and seed with the crowd grey and every figure the far one, in the shed
  the hall was, with every player in the T-shirt, jeans and boots, the riser's face dark, every lamp's light whole
  on the band, every shadow's edge one width, the players without their small detail and the haze read column by
  column (`&variety=0&club=0&wardrobe=0&strip=0&hold=0&penumbra=0&small=0&hazesmooth=0`, the rig page's own
  words). The gear's finishes have no such word (`&finish=cherry` on the rig page is every finish as
  built). The hall's and the room's light's switch is `&hall=0&ambient=0` on the rig page still, the shadows'
  `&shadows=0`, the players' `&people=0`.
- **As built / Objects: as they were** (2026-11-20, while the owner judges the stage's rebuilt objects in
  the show): the button beside the seed, or **O**, draws the same song and seed with them rebuilt (the default) or as they were
  (`&detail=0`: the rig page's own word, so the planner writes the same show both ways and only the page is loaded
  again).
- **As built / Fills: off** (2026-11-18, the button's until 2026-11-20; `&fills=0` still on the rig page): the button beside the seed, or
  **O**, writes the same song and seed with a short high guitar line in a gap of the voice played as a lick (the
  default: `planner/README.md`, "Fills") or without the fills (`&fills=0`, the planner's `--no-fills`). The word is
  one of [src/planner-switches.ts](src/planner-switches.ts)'s: the dev server took it on its own reload, no restart.
- **As built / Landings: before** (2026-11-18; the button's until the owner had said of The Metal "that seems to have
  done the trick"; `&arrivals=0&drive=0` still on the rig page): the button beside the seed, or
  **O**, writes the same song and seed with a build ending where the band lands and no shot held past twelve seconds
  where the band drives (the default: `planner/README.md`, "A climb ends where the band lands") or as before both
  (`&arrivals=0&drive=0`, the planner's `--no-arrivals --no-drive`). **The switch had not worked on a library
  track**: the planner's switches were listed in three places (the rig page, the dev server's endpoint for the repo's
  songs, the player's for a library track), the player's knew three of the fourteen (`size`, `line`, `figures`) and
  the rig page did not pass on `holds`, so this button wrote the same show both ways for every library track since
  the figures', and for every track on the holds'. One list now ([src/planner-switches.ts](src/planner-switches.ts):
  `plannerArgs`, `plannerQuery`), used by all three and held to the planner's CLI by
  [src/planner-switches.test.ts](src/planner-switches.test.ts). Changes to `vite.config.ts` and `server/http.ts`: the
  dev server must be stopped and started for the switch to reach the planner.
- **As built / Holds: before** (2026-11-17, while the owner judges the cap on one shot): the button beside the seed,
  or **O**, writes the same song and seed with the camera never holding one shot past its class's cap (the default:
  `planner/README.md`, "The camera across a song") or as before it (`&holds=0`, the planner's `--no-holds`: a long
  hold unbroken). A change to `vite.config.ts`: the dev server must be stopped and started for the switch to reach the
  planner.
- **As built / Stage: bare** (2026-11-16, while the owner judges the stage set): the button beside the seed, or **O**,
  draws the same song and seed with the band's stage set (the default: "The stage set" above) or on a bare stage, as
  before (`&band=0`, read by the rig page itself: no restart of the dev server).
- **As built / Kit carry: off** (2026-11-16; the button's until the owner had said "i think we're looking good on both
  counts"; `&carry=0` still on the rig page): the button beside the seed, or **O**, wrote
  the same song and seed with the kit carried through the gaps the analysis left (the default: `planner/README.md`,
  "The kit carried through the analysis's gaps") or on the map's lanes as the analysis left them (`&carry=0`, the
  rig's lanes too). It changes nothing in a song with no such gap (in the library, all but Hurricane, Too Close, Armin
  van Buuren, Clubbed to Death, According to You, Midnight Runner and The Phantom of the Opera). The dev server passes
  `&carry=0` on once it has been stopped and started (until then the planner carries and the rig's lanes do not).
- **As built / Cuts: on the grid / Note patterns: off** (2026-11-16; the button's until the owner had said of them "okay,
  i think it looks pretty good"; `&cuts=0` and `&patterns=0` still on the rig page): the button beside the seed, or
  **O**, went round three places on the same song and seed: the show as built; with the camera's cuts on
  the grid's bar lines, as before (`&cuts=0`; built, they are made on the nearest chord change where the beat grid is
  not to be trusted: `planner/README.md`, "Cuts on the music"; no difference in a song whose grid is trusted
  throughout, A Way Away the most); without the note patterns (`&patterns=0`: an arpeggio's notes otherwise ring on
  as strings, a fast run or trill glides: "Note patterns"). The dev server passes `&cuts=0` and `&patterns=0` on once
  it has been stopped and started (until then every place reads as built).
- **Passage steps: on / off** (2026-11-15; the button's until the owner had said of the slow songs' "the step ups are
  looking pretty good"; `&steps=0` still on the rig page): the button beside the seed, or **O**, wrote the same song and seed with a still
  song's stretch where the band comes in played at the class it scores at, two classes up at the most, and a slow
  song's passages that score above slow played at mid (the default; `planner/README.md`, "Energy by passage: where
  the band comes in to a still song" and "Slow songs step too") or the whole song at its own class, as before
  (`&steps=0`); the music plays on and the show comes back in a second or two. It changes nothing in a song with no
  such passage (in the owner's library, all but A Way Away and six slow songs: Livin' For You, Yellow, Artillery, In
  This World, Clubbed to Death, the Phantom).
- **The licks** (2026-11-15: a short punchy lick played as a statement; `planner/README.md`, "Licks: a statement
  piece"). The button that compared them was this one until the owner had said of them "Reads well now"; a show
  without them is still a word on the rig page's own URL (`&licks=0`) and in the planner (`--no-licks`).
- **The beam designs** (2026-11-15: a design in the beams on the first phrase of a big passage;
  `planner/README.md`, "The beams: aims and designs"). The button that compared them was this one until the owner
  had said of them "they look pretty good so far"; a show without them is still a word on the rig page's own URL
  (`&beams=0`) and in the planner (`--no-beams`).
- **The rock rule** (2026-11-15: a rock song the score calls slow plays as a mid song; `planner/README.md`,
  "Energy: the song's class before its passages"). The button that compared it was this one until the owner had
  judged it; a show without the rule is still a word on the rig page's own URL (`&rock=0`) and in the planner
  (`--no-rock`).
- **The vocal designs** (2026-11-15: a still or a slow song's choruses wear a laser design that follows the voice;
  `planner/README.md`, "Vocal designs"). The button that compared them was this one until the owner had judged them;
  a show without them is still a word on the rig page's own URL (`&vocals=0`) and in the planner (`--no-vocals`).
- **The title card fits its names** (2026-11-15, the owner on Livin' on a Prayer: "the title seems to be doubled ...
  if a name is too long or two many rows, it doesn't work in that template"). Three rows at the size made for two ran
  off the bottom of the wall. The rows are sized so that the block fits the wall's height, a row far too wide is
  broken in two where there is a row to spare, and each row is brought down to the wall's width
  (`src/wall-text.ts` `titleLayout`). A name said twice running is said once (`cleanTitle`: the artist's folder and
  a file named for the artist too gave "Bon Jovi - Bon Jovi - Living On A Prayer"), and a new import's title loses
  the artist a file name or a tag put in front of it (`server/probe.ts` `stripArtist`); a track imported before keeps
  its stored title in the list, and the wall and the map's title say it once.
- **The dials** (2026-11-15: the haze, its churn and wind, the lasers' power, the bloom and the exposure follow the
  song; `planner/README.md`, "The dials as cues"). The button that compared them was this one until the owner had
  judged them ("the dials look good"); a show without them is still a word on the rig page's own URL (`&dials=0`) and
  in the planner (`--no-dials`). In the debug mode the readout's second line says what the air and the grade are now.
- **Debug mode** (the owner, 2026-11-12: "we should have a debug mode that turns on all the old data for
  troubleshooting"). **D**, the dials button on the top bar, or `/?debug=1`; it is remembered. The rig's own
  readouts and dials come up over the show, drawn clear of the player's bars and panels: the overlay (resolution,
  scene, sheet, frame and GPU times, the heads lit, the haze), the panel (the mode, the grid, the eight sliders, the
  screenshot and the bench) and the line with the bar, the beat and the section's label and treatments. The top bar
  says what the player knows (the track's slug and status, which audio it plays and where, the show's state, how long
  it took to come up, its seed and the sheet's label) and links the same show on the rig's own page (its loop, its
  seek, the show picker), the song map and the cue sheet as the planner wrote it. With the mode on, the rig's keys
  work from the player too: 1 to 4 the camera presets, 0 the show's own camera, S a screenshot, B the bench.

**Where things live.** Nothing of the owner's music is in the repo. `<work_dir>/library/` (the analysis work dir of
`analysis/tracks.local.json`; `REFRACT_LIBRARY_DIR` overrides) holds `library.json`, `playlists.json`, `queue.json`,
`maps/<slug>.json` and `inbox/`; the decoded mix, the stems, the stage records and the cover stay in the analysis's
own cache entries, as for the eval tracks. The repo's `maps/` stays the eval set (the tests run over every map in it).

**The code.** `server/` is the player's Node side, with no Vite in it but the mount (`vite-plugin.ts`): `library.ts`,
`importer.ts` (the queue; it follows the analysis's `@event` lines and is tested against a stand-in for it; and the
two ways the analysis is started, the kept worker tested against a stand-in process in `worker.test.ts`),
`playlists.ts`, `probe.ts` (ffprobe's tags, the path as the fallback, the folder scan), `service.ts`, `http.ts`
(`/api/player/*`, server-sent events, Range audio; it also answers this page's own requests, `/maps/<slug>.json`,
`/api/generate`, `/audio/<slug>.wav` and the rest, for a library track). `src/player/` is the page: `playqueue.ts`
(order, shuffle, repeat; tested), `folders.ts` (paths as the folder view handles them; tested), `main.ts`, `dom.ts`. `REFRACT_ANALYZE` (a command, its words joined by `|`) runs a
stand-in for the analysis that speaks the same lines, for working on the player without the GPU.

**Not in this cut.** The desktop shell (the page runs in a browser on the dev server; the server side is plain Node,
so an Electron main process can hold it as it is), the viewer's map and cue lanes in the same app, editing a track's
names in the page, and holding the import automatically while a show plays (a show stutters while the analysis has
the GPU: pause the import to watch one).

## Run it

```bash
cd rig
npm install
npm run dev
```

**The show picker** (the transport's first control, since 2026-11-09) lists the shows that are ready to play and
loads the one you pick: the hand-written sheets in `cues/` made for the rig's current show version (`show_version`
in the sheet, `SHOW_VERSION` in [src/shows.ts](src/shows.ts), now 1) whose track has a song map and a decoded mix in
the work dir, titled from `analysis/tracks.local.json` (the dev server's `GET /api/shows`; the console says why a
current sheet is left out). Picking one reloads the page on `?scene=<its scene>&sheet=<it>&track=<its track>`,
keeping the viewer's own settings (`res`, the render options) and the audio box (`?audio=1` opens with it ticked).
Bump `SHOW_VERSION` when a change to the rig or the sheet format means the shows made before it need revisiting; a
show drops out of the picker until its sheet is brought up to date and stamped again. Under a second heading, **library tours**, the picker lists the sheets that are not shows but are watched to judge a
vocabulary by eye: a sheet is a tour when it names itself one (`"tour": "<its title in the picker>"`) and carries no
`show_version`; the same map, scene and audio are asked of it. Today those are the show library's reel, its sweep tour,
its drop tour, its development tour and its emitters tour (the new laser emitters and the big designs, 2026-11-10), and the rig's row patterns proof (the owner, 2026-11-09: they could only be reached by their URL).
Today the picker holds the six
target shows, each stamped `"scene": "house", "show_version": 1`; a sheet that names its `scene` plays there when the
URL gives none.

**Generated shows** (the planner's rules, the rebuild's step 3; the owner, 2026-11-09: built on demand, not committed).
Under a third heading, **Generated**, the picker lists every analysed track with a song map and a decoded mix (the six
target songs and the unseen ones), each "(generated)". Picking one reloads the page on
`?scene=house&track=<slug>&gen=1`, and the page asks the dev server for the show (`GET /api/generate?track=<slug>&seed=<n>`),
which runs the current planner then and there (`node planner/src/rules/cli.ts <slug> --stdout`, a child process, so a
planner edit needs no restart). A generated show is deterministic: its seed is the track's own hash unless the URL
asks for another (`&seed=<n>`). **The seed is on the transport** beside the picker: type another and press Enter to
see how the song plays with it (the URL keeps it; clear the field for the track's own). A verdict, the commit and the
seed reproduce what was seen. `&size=0` asks for the show without the planner's size rules (`planner/src/rules/size.ts`,
2026-11-11: a loud passage in a fuller look, the climax grown and lifted), the show as it was before them, for a
comparison on the same seed; the overlay's sheet line says "the size rules off". `&line=0` asks for it with a fast part
as before 2026-11-12, every note a stab on its own beam and the stabs travelling the row at the notes' rate
(`planner/README.md`, "A fast part as a line"), for the same comparison; `&figures=0` with the line and without the
figures of the same day ("The figures"). The generated sheets are stamped `show_version` 1 and carry a `generated` block (the
rules' version, the seed, the class, the song's dosage budget and what the show asked for); `rig/src/generated.test.ts`
plays every analysed track's show on the house with no warning. The headless bench opens one with `GEN=1` (and
`SEED`), and `scripts/bench-generated.mjs` benches every analysed track at its generated show's busiest passage.
The transport puts the bar's information (the bar, the beat and the section's label) on a line of its own above the
controls, so the playback bar keeps its width whatever the label says, and the time readout a fixed width (the owner,
2026-11-10).
**The path shape** (2026-11-10, for the planner's voice glide): `shape` with `kind: "path"` and `points: [[beat, degrees],
...]` (beats from the cue's beat, rising) adds those offsets to pan, tilt or zoom, joined straight and held past the ends,
riding on whatever the base aim is, under the class's start and end envelope like any shape; the steepest stretch is
held to the class's slew (a warning past it), and a path needs two points.
`npx tsx scripts/motion.ts [slugs]` measures how much of a show moves (the owner, 2026-11-09: "most of the song is
relatively static"): the rig's own evaluation every 0.1 s, the share of lit fixture-time moving (heads, lasers), the
lasers' time turning, and the share of the song standing still, for each target sheet beside its generated show.
`npx tsx scripts/stabs.ts [slugs or map files] [--no-line] [--no-figures] [--leads] [--bars] [--voice] [--seed n]` measures the lasers that
play a part (the owner, 2026-11-12: at a solo's speed the melody's stabs "really just look like strobes"): passage by
passage, the notes a second, the beams coming up a second, how often that is on another projector of the row and how
far away, how long a beam stays up, the projectors that play in a bar and how many are up at once (a unison is not a
hop); and over all of them, the time spent in each band of flashes a second. `--leads` counts the bars a part is drawn
in: in a solo, where the reading says the lead leads, and elsewhere.

`npx tsx scripts/dynamics.ts [slugs] [--passages] [--seed n] [--no-size] [--fast]` measures whether a show follows the
song's level (the broad audit, 2026-11-11): the light that is up bar by bar (every head and laser pair's intensity, a
laser by its lit beams) against the reading's loudness level; the quiet bars' light over the loud bars', the range,
the correlation, each chorus's and drop's light in song order, the arrivals, and the landing beat by beat (the
arriving bar's first beat over the last beat before it); `--passages` lists each passage with
its treatment, its level and what is lit.

`npx tsx scripts/dials.ts [slugs] [--seed n]` measures what the dials do through a show (2026-11-15): at the middle
of every bar the haze's density and structure, the lasers' power against the sheet's, the bloom and the exposure;
their ranges, how often each moves, and the haze against the reading's level bar by bar. Each generated show with
the dials' cues and without them (`planner/README.md`, "The dials as cues"), then the six hand-written target shows.

`npx tsx scripts/vocals.ts [--sheet file | --song slug [--seed n]]` measures whether the vocal designs follow the
voice (2026-11-15; `planner/README.md`, "Vocal designs"): the lasers ten times a second beside the voice's line, for
every section that wears a design (the vocal tour's, or with `--song` a generated show's, beside the same bars
without the designs): where the ribbon's band sits against the pitch, whether the bloom lights what its phrase's plan gives it at every note, how the halo swells after a note; how many
beams the projectors show (a projector a member chase has dark shows none); whether every projector of the design's
mounts is given the design; and whether any other laser is lit beside it.

`npx tsx scripts/shafts.ts [slugs] [--seed n] [--sheet name]` measures what the beam class does in a show
(2026-11-15: `portal-beam` and `house-beam`, the library's `shafts` and `house-shafts`): how much of the song each
cluster is lit, how bright, how much of that it is moving, and its stretches by bar.

`npx tsx scripts/beams.ts [--sheet name]` measures the beams in the room (2026-11-15; `planner/README.md`, "The
beams: aims and designs"): each projector's shaft from its lens to where it lands. For the beam tour: how upright
the columns stand and what they land on, how near every line passes the knot's point and its two halves, the comb's
leans and their swings, the crown's opening bar by bar, the steps (never two lit in a row, a shaft a kick, the way
they walk), the searchlights' swing and cycle, and the nearest a lit shaft passes the camera's lens (the haze starts
2 m from it). With `--sheet`, any sheet's rows section by section. With `--song [slug] [--seed n]`, a generated
show (every eval track where no slug is given): each beam design it wears, the shafts lit a bar in, whether any is
lit on the way in, the nearest a lit shaft passes the lens in and around it, the shot, and the rows after it, beside
the same show without the designs.

`npx tsx scripts/licks.ts <slug> [--seed n]` measures a lick's statement (2026-11-15; `planner/README.md`, "Licks: a
statement piece"): a repo map or a library song's generated show through each lick the reading found, the laser rows
that carry light, the projectors lit, the beams shown and the spots' level, beside the same show without the
statements; and the laser cluster that plays the lick's notes, its share of the lasers' light, and a lit beam of it
against one of the rest's (the owner, 2026-11-15: "the laser that plays the actual note is drowned out").

Open http://localhost:5191/rig.html in Chrome or Edge (WebGPU required; the page refuses the WebGL fallback; the base
URL is the player's since 2026-11-18, and the addresses below go after `/rig.html`). The
canvas renders at **2560x1440 internally whatever the window size** (`?res=1920x1080` to change) so the
overlay always measures the acceptance resolution. **By default the rig plays the planner's show**: `?track=one`
(the default track) loads `maps/one.json` as the beat grid and `maps/one.cues.json` as the cue sheet, the whole
song, through the scene's role map ([scenes/README.md](scenes/README.md#roles)); press **space** to play, tick
**audio** to hear the mix in sync when the work dir is present, and seek anywhere. **`?scene=house&track=one` is
the planner's show on the house rig** of docs/RIG-DESIGN.md (`scenes/house.json`: 96 heads, 25 laser
projectors, the crowd; [The planner's show](#the-planners-show) below). `?sheet=<name>` plays a hand-written
sheet from `cues/<name>.json` instead, on the grid it was keyed to (the pilot-grid fixture for the One sheets,
`maps/amaranth.json` for the Amaranth showcase: `?scene=house&sheet=one-heavy-house` is the house's hand-written
show, `&sheet=showcase-house` its tour, `&sheet=showcase-amaranth-house&track=amaranth` thirty seconds of
Amaranth's first chorus using every action the rig has (bars 34-49: a build, the drop, a breakdown),
`&sheet=showcase-language-house&track=amaranth` the same bars written as looks, programmes and sections with every
control of the show language at least once ([The show language](#the-show-language)),
`&sheet=target-sk8er-boi-house&track=sk8er-boi` **the first hand-written target show**, Sk8er Boi whole,
`&sheet=target-someone-like-you-house&track=someone-like-you` **the second**, Someone Like You whole, the still class,
`&sheet=target-becoming-insane-house&track=becoming-insane` **the third**, Becoming Insane whole, the frantic class
([The target shows](#the-target-shows)); the stage stays dark until the show is first played or seeked,
`?scene=showcase&sheet=showcase` the showcase tour of every cluster, laser mount, haze setting and camera; `?scene=club&sheet=one-heavy-club` the club). `?scene=<name>` loads
another scene file (`scenes/<name>.json`, the rig's layout as data), and `?bars=132-139` sets the loop range.
`npm test` (node:test through tsx) holds the default scene against the rig's old literals, the cue engine against
a dump of the show as the literals produced it, the house scene and its two sheets against the design's counts,
and the planner's sheet for One against the house through the role map (every role lit at the heavy verse, no
warnings) with the planner's actions; `npx tsc --noEmit` type-checks.

| key / control | what it does |
|---|---|
| space, R | play/pause, restart at the loop range's start |
| loop, loop bars | loop the bar range (map bar indices; the whole sheet by default, `?bars=a-b` or the two inputs narrow it); unticked, the song plays to the end and stops |
| mode select, F | `froxel fog (compute)` / `additive cone meshes` (the fallback) / `no volumetrics` |
| grid select | froxel grid, 160x90x64 ... 480x270x160 (the default) |
| haze x | multiplier on the cue sheet's haze density (0.035/m by default, 0.05/m from bar 134) |
| structure, scale | multiplier on the cue sheet's haze structure amount (0.7 by default; 0 = uniform haze), and an override of the noise scale in metres (0 = the cue sheet's 7 m) |
| bloom, exposure, spot power, laser power, phase g | look knobs; phase g is the Henyey-Greenstein anisotropy (0.3: beams aimed at the camera read brighter); laser power is the radiant power per beam the haze sees |
| lasers light the haze, L | the laser cylinders in the froxel pass on/off (the emitter cores stay) |
| 1 / 2 / 3 / 4 / 0 | force the wide / mid / low / crowd camera preset / back to the cue sheet's camera track |
| S, B, H | 1440p screenshot to `spike/`, 5-second bench (numbers in the overlay and `window.__bench`), hide the UI |
| audio | plays the track's decoded `mix.wav` in sync if the gitignored work dir exists (`analysis/tracks.local.json`); the grid's times are the song's own, so the show and the audio agree whichever sheet plays |
| `?cull=0` | the froxel pass gathers every cone at every froxel (the signed-off kernel) instead of each tile's culled list; the A/B reference for the cone cull below |
| `?stress=96` | lights that many cone lights in all: the rig's 57 plus copies of them with jittered aims, so the house-rig count can be measured before the house rig exists |

`npm run bench` reproduces every number below: it drives the page in headless Chrome with the GPU enabled
and the frame-rate limit off, benches each mode and grid for 4 s (and, on the 480 and 320 grids, each of the
post-decision features switched off in turn), takes the screenshots, and writes `spike/bench.json`.
`SHOTS_ONLY=1 SHOT_LIST="name:time[:mode[:grid[:camera[:features]]]],..." node scripts/bench.mjs` takes
captures only (no benches, `bench.json` untouched), for checking a change at any song time; `features` is
one of `all`, `no-laser-haze`, `no-structure`, `none`, `cull-off`, `stress-96`, `stress-96-cull-off`,
`no-wall-light` (the LED wall's light into the haze off), `haze-glow-only` (the laser glow without the emitter
cores, for calibrating). `SCENE=club` benches another
scene: its numbers go to `spike/bench-<scene>.json` and its captures get a `<scene>-` prefix, so the default's
stay the reference. The bench plays the planner's sheet for `TRACK` (default `one`) like the page does;
`SHEET=one-heavy-house` plays a hand-written sheet instead (the signed-off rows below were measured with the
hand-written sheets, so reproducing them needs `SHEET=`), and `BENCH_T` is the song time the rows play from
(default 274.5 s, bar 134 of the pilot grid; the planner's show on One is busiest around bar 136 of the map,
303 s). `MODES`, `GRIDS`, `FEATURES` and `BENCH_MS` narrow a pass (`MODES=froxel GRIDS=480x270x160
FEATURES=all` is one row); `BENCH_OUT` and `SHOT_PREFIX` name the outputs; `BENCH_BARS=49-49` loops the rows over a bar range, so a row timed
near the end of a short sheet does not wrap round to its quiet start. `node scripts/pixdiff.mjs a.png
b.png` reports the max and mean difference between two captures (no dependencies), for proving a change
invisible. `RIG_URL=http://localhost:5193` runs the bench against (or starts) a server on another port, so a
worktree's bench never talks to another checkout's dev server. Before timing a row the bench waits for the
page's rolling GPU pass time to hold within 6 % for 2 s (`BENCH_SETTLE_MS` caps the wait at 30 s,
`GPU_SETTLE_PCT` widens the band): the card climbs its boost clock over about 10 s of sustained load (RTX
4070 Ti, 1500 to 2730 MHz) and drops it again on any stall, and a row timed during the ramp reads 25-35 % slow
(the planner's frame 4.7 ms for 3.7-4.1, the everything-lit house frame 7.3 ms for 5.5; found 2026-11-07 when
the planner row was re-taken, see "The planner's show"). Each row records the SM clock `nvidia-smi` saw
during its window (`smClockMHz` in the JSON, printed after the row), so rows taken at different clocks are
not compared by mistake. Check `nvidia-smi` before a row as well: another program on the GPU (the owner's
game) holds the card at full boost, which leaves the pass timestamps right but makes the frame interval
meaningless.

## Export a show to video

`node scripts/export.mjs <slug> [concert|drive|game --presses run.json] [1440p60|1440p30|1080p60|1080p30] [h264|h264+av1|av1] [--seed n|own]` renders a track's
generated show to an MP4 with its audio, without screen recording and faster than playing it, into `<work dir>/exports/`.
The picture and the files mix and match (the owner, 2026-11-17; [scripts/export-settings.ts](scripts/export-settings.ts)),
the words in either order, 1440p60 and `h264` when none is given:

| picture | size | H.264 bitrate |   | files | written |
|---|---|---|---|---|---|
| `1440p60` (default) | 2560x1440, 60 fps | 40 Mbit/s |   | `h264` (default) | `<slug>.mp4`: H.264 High, the master |
| `1440p30` | 2560x1440, 30 fps | 20 Mbit/s |   | `h264+av1` | that and `<slug>-av1.mp4` beside it |
| `1080p60` | 1920x1080, 60 fps | 22.5 Mbit/s |   | `av1` | `<slug>-av1.mp4` alone |
| `1080p30` | 1920x1080, 30 fps | 11.5 Mbit/s |   |   |   |

A setting other than the defaults names the file after it: `sandstorm-1080p30.mp4`, `sandstorm-1440p30-av1.mp4`,
`sandstorm-seed7.mp4`. **Each export is another show** (the owner, 2026-11-17: "have these use a random seed by
default"): the seed is drawn at random as the player's dice draws one, and the file is named after it
(`sandstorm-seed482913075.mp4`), so `--seed 482913075` exports the same show again; `--seed own` exports the track's own
seed (the show the player plays before its dice is pressed), named without one (`sandstorm.mp4`). The AV1 copy is the H.264 MP4 transcoded on the card (NVENC's AV1, 10-bit against banding in the
haze, constant quality `--av1-cq 36`; SVT-AV1 on the CPU where the card has none): about a fifth of the size at a VMAF of
97 against the H.264 (Sandstorm's busiest 20 s at 1440p60: 8.3 Mbit/s for the H.264's 40; cq 30 gave 98.2 at 12.3), at
about 2.7 times real time on top of the export. `av1` alone still makes the H.264 MP4, as the copy's source, and drops
it. AV1 plays in Chrome, Edge, Firefox, VLC, YouTube and Windows 11; older phones and TVs cannot decode it, where H.264
plays everywhere. `--mbps n` sets the H.264 bitrate (the same bits a pixel as 40 at 1440p60), `--fps n` and `--res
WIDTHxHEIGHT|1440p|1080p` set the picture by parts, `--from s --to s` exports a part of the show (song seconds), `--out
file.mp4` writes elsewhere (the AV1 copy beside it as `file-av1.mp4`, or to `file.mp4` itself when it is the only
file), `--keep` keeps the temp folder. The rig's dev server must be up (`RIG_URL` for another than 5191); the script
will not start while the player is importing (the two would share the card; `--anyway` overrides). Needs Chrome or
Edge (`CHROME=<path>`) and ffmpeg on the PATH.

How: the script drives the rig page headless as `scripts/bench.mjs` does (the same Chrome flags give WebGPU on the
card) at `/rig.html?scene=house&track=<slug>&gen=1&export=1&fps=..&res=..`. With `?export=1` the page waits for what its
opening frames read (the album art, the decoded mix's waveform, the fonts), then `__rig.exportShow()` draws the show
on its own clock ([src/export.ts](src/export.ts)): frame k at song time `start + k/fps` exactly, from the show's
window start to its end, each time from the frame's number (no step summed, no wall clock read), through the page's
own `draw` (the dissolves, the band, the wall: everything at play speed reads the song time it is given). Three.js
draws its passes (the scene, the lasers, the bloom) once a frame and counts a frame on the browser's own tick, which
an export outruns; the export counts one per frame as the tick does at play speed, or a pass drawn for an earlier
frame would be shown again (found because two exports differed: the passes were redrawn wherever a tick happened to
fall). Each frame goes from the canvas to WebCodecs (`new VideoFrame(canvas)`, H.264 High at the lowest level that
holds it, the card's encoder) and the loop waits whenever the encoder holds three frames, so none is dropped; the
stream comes back to the script in 4 MB batches (`page.exposeFunction`, so the dev server needs nothing new). Chrome
offers the card's encoder above 1080p at 30 fps at the most (what it reads of NVENC, which encodes 1440p60 with room
to spare); the frame rate is only the rate control's hint, so at 1440p60 the encoder is told 30 with half the bitrate a
second, the same bits a frame (40 asked, 39.3 given over Sandstorm). Then ffmpeg muxes the stream with the track's
decoded mix (`mix.wav` in its work dir entry, found as the dev server finds it, read until two reads agree): frame k
at k/fps in the MP4's timing, the mix from the show's start (song time `start` is the video's 0), AAC 320k, the
stream's level and colour set (BT.709, limited range, the sRGB curve: what the encoder reports and the header leaves
out). The copy into the work dir is read back until a read agrees with the file made.

**The night drive** (2026-12-19): `drive` among the words exports the song's night drive in place of its concert, named
for it: `node scripts/export.mjs alan-walker-faded drive 1080p60 av1 --seed own` writes
`alan-walker-faded-drive-1080p60-av1.mp4`, the drive the player shows for that song. The same way: the script opens
`/drive.html?export=1`, which waits for the cover and the far city's equalizer, then `__drive.exportShow()` draws each
frame at its song time through the page's own `frame`. Its city of thin lines and windows going by needs more bits than
the hall: twice the H.264's (45 Mbit/s at 1080p60) and the AV1 copy at `--av1-cq 32` (VMAF 97.7 across Faded's drop,
where 36 gave 95.7). The AV1 copy is always in the limited colour range: the drive's stream came out of Chrome 159 in
the full one, and a player that does not read the tag shows that with crushed blacks (the H.264 file keeps what Chrome
gave, tagged). Faded, 12750 frames at 1080p60: 120 frames a second, 2x real time, 163 s in all, 262 MB; every check of
`export-check.mjs` passes.

**The game** (2026-12-24): `game` exports a run of the night drive's game: `--presses run.json`, a list of `[time, -1 or 1]`, one for
each lane change left or right, on `--level` (`expert`), on the traffic of the track's own seed (`--seed n` for a run driven on another). The run is driven again on the export's clock (the same presses
give the same run), and `src/drive/game-film.ts` adds what is no part of the canvas: the score, the words by the car and
the cards, drawn over each frame by the browser from the page's own markup and style; and the sound, the song mixed in
one go with the cars passed close by and muffled at each crash. One whose lights go out winds down as in the
game, and its film is over a few seconds later. It is never kept as a best run. Amaranth's 14242 frames at
1080p60: 78 a second, 280 s in all, 425 MB as AV1.

`node scripts/export-check.mjs <export.mp4> [--against <other.mp4>]` checks an export: every frame at k/fps and the
frame count drawn; the audio against the mix at 10, 50 and 90 % of the song (cross-correlated, the lag must be 0
samples); the frames' rise in brightness on the map's kicks (the show's own clock for its flashes: averaged over the
kicks it must peak on the kick's own frame, in each third of the song); each kick's flash against the kick in the
MP4's own audio, to the millisecond (the flash after the map's kick, the export's part, must sit inside its frame in
every third; the map's kick after the sound, the analysis's part, is reported); and with `--against`, whether two
exports hold the same stream (two AV1 copies: the same decoded frames). The export writes what the check needs in the
file's comment (the track, the window, the fps, the stream's and the mix's hashes; an AV1 copy its master's hash and its
cq). The AV1 copy of a 30 s stretch of Sandstorm passes the same checks (the audio to the sample, the kicks' flashes on
their own frames) at 6.8 Mbit/s against its master's 37, VMAF 96.7.

Measured on Sandstorm (2026-11-17, RTX 4070 Ti, Chrome 157, the generated show on the track's own seed, the owner's
Chrome and a game on the card at 5-15 %):

| setting | frames | loop | frames a second | real time | file |
|---|---|---|---|---|---|
| 2560x1440 at 60 | 13495 | 163.0 s / 170.2 s | 82.8 / 79.3 | 1.38x / 1.32x | 1062 MB, 39.3 Mbit/s |
| 1920x1080 at 30 | 6748 | 75.8 s / 75.1 s | 89.0 / 89.9 | 2.97x / 3.00x | 307 MB, 11.1 Mbit/s |

(two runs each; the script's whole run adds about 25 s at 1440p60 for loading, the mux and the copy). The card is the
limit: 89 % busy at full boost through a 30 s export at 1440p60, its encoder 10 %; a frame costs about 3.8 ms of the
page's drawing and 8.2 ms of waiting for the card. Software H.264 (Chrome's own, what 1440p60 fell to before the hint)
ran 55 frames a second and gave 27.5 of the 40 Mbit/s. The checks pass on both: the audio in place to the sample at 10,
50 and 90 %; the brightness on 368 kicks peaking on the kick's own frame in all three thirds (at 1440p60 5.2, 14.6 and
10.7 against at most 1.3 on the frames either side); the flash a median 6.7 ms after the map's kick in every third at
60 fps (13.3-16.7 ms at 30: about half a frame, as a frame that shows its time until the next must), the map's kick a
median 15, 6 and 3 ms after the sound's onset in the thirds (the analysis's, the same at play speed). Two runs at each
setting gave the same stream byte for byte (sha256 `ac232bd7...` at 1440p60, `480c6d6e...` at 1080p30).

**The dissolves crossfade since 2026-11-17** (found by the export, fixed at the owner's word). Until then a dissolving
camera cut did not dissolve, at play speed or in an export: both shots of a dissolve are drawn in one browser frame and
three drew its passes only once in it, so the incoming shot was the outgoing shot's scene, lasers and bloom under the
incoming haze, and the picture jumped to the new shot when the dissolve ended (Sandstorm's bar 58 cut, 0.35 s, looked at
frame by frame). `draw` now counts the incoming shot as a frame of its own to three (`nodeFrame`, the same counter the
export steps): both shots are live and the outgoing one fades out, in the export and on the live page alike. The cost is
what the dissolve was always meant to cost, two full renders a frame while it runs: Sandstorm's two dissolves, paused
mid-way at 1440p, 15.8 and 13.3 ms of GPU against 7.7 and 6.6 ms just after them (over the 12-13 ms budget for the
twenty-odd frames of a 0.35 s dissolve; under the 16.7 ms of a 60 Hz frame).

## What is built

- **Rig** ([scenes/default.json](scenes/default.json), loaded by [src/scene-loader.ts](src/scene-loader.ts)
  into the containers of [src/rig.ts](src/rig.ts), which declares no fixture itself): 49 moving-head spots in
  7 clusters of 7 — `floor` (downstage deck edge), `deck` (upstage, in front of the LED wall), `truss` (portal
  top), `mid` and `high` (two upstage trusses), `foh` (front-of-house truss behind the camera), `towers`
  (three up each portal leg plus the apex) — 8 washes on the portal and high trusses, 8 lasers in 4 room
  positions (below), lattice trusses (the portal, mid, high and FOH trusses, and a house truss over the
  audience), a floor that reaches 31 m into the house, a procedural LED wall capped so it never dominates.
  Prism-like stage proportions (28 m portal, 11 m high). The scene file is the layout as data
  ([scenes/README.md](scenes/README.md): the schema, the units and axes, the binding contract): house and stage
  numbers, set pieces from a small library (floor, lip, trusses, LED wall or LED triangle), and **clusters**
  as in [docs/RIG-DESIGN.md](../docs/RIG-DESIGN.md) — a fixture class, members with position and mount frame,
  the mirror rule, a laser spec per mount, and a list of **jobs** (`at-stage`, `over-crowd`, `sky`,
  `cross-room`, `floor`), each an aim family the scene defines. A second scene, `club.json`, is a small room
  with an LED triangle, floor lasers and side-wall lasers (`?scene=club`).
- **Mirrored pairs as one object**: a cluster is mirrored pairs, a centre head, or both; the pair carries one
  pan/tilt/zoom and the right member's mount frame is the mirror image of the left's, so identical channel
  values give exactly mirrored beams by construction. The centre head's pan is pinned to 0 (it is the axis).
  Positive pan is "inward" for every head; `fan` spreads pairs by weight (outer 1, middle 2/3, inner 1/3).
- **Binding and jobs** ([src/cues.ts](src/cues.ts)): a cue sheet names clusters (`truss`, `cluster:truss`, the
  spike's `lane:truss`) or classes (`wash`, `laser`, `class:spot`) plus the groups `all`/`spots`/`washes`/
  `lasers`; every name is resolved against the loaded scene before the show is built, and an unknown one
  refuses the sheet with one error listing every problem and the scene's clusters. An `aim`/`laser` cue may
  give `job` (with `fan` as the spread) instead of pan/tilt; the rig resolves it per pair from the cluster's
  aim family (a point to converge on, or a direction), first version, documented in the scenes README. The
  demo sheet names pan/tilt directly and produces exactly what it did from the literals (`npm test`).
- **Fixture classes** with per-class slew (deg/s) and accel time: spot 200/160, beam 300/240, wash 120/100,
  laser 1500 (galvo). Beam angle, soft edge and power per class.
- **The `beam` class** (the design doc's narrow sharp shaft, the white lines of `floor-fans-red-white`): a cone
  light 2 to 4 degrees wide with a hard edge (0.9 of the cone is core) at 1.2 of a spot's power, which per
  steradian is about thirteen times a 10 degree spot: a thin bright shaft. It is a cone light like a spot, so it
  goes through the same froxel gather and per-tile cull, lights the floor and the crowd the same way, and draws
  in the cone-mesh fallback; nothing in the passes is special-cased. The froxel pass still band-limits its edge
  to two columns (5-10 px at 1440p on the 480 grid). Selector group `beams`; `all`/`spots` do not include it.
- **The crowd as a sea of people** (`crowd` piece, [scenes/README.md](scenes/README.md); src/crowd.ts; 2026-11-11). The
  owner on Get Lucky, 2026-11-10: "can we make a more high fidelity crowd that looks more like a sea of people instead
  of like a bumpy landscape?", the laser sweeps over the crowd making plain what it looked like. Decided with the owner:
  instanced low-poly figures replace the noise lumps, without separate arms in this first pass ("lets make the base
  models without separate arms first, just to test and keep it simpler, and then we can see if we want to test that");
  beams land on the figures' shapes; the crowd moves subtly with the music. **The owner's first watch, 2026-11-11: "i
  think it looks great".** Then the arms, on trial ("lets try it, but be ready to revert. it looks quite good now, so if we
  get this right it'll be good, otherwise we won't keep it"): hands going up on the drops. **The owner's verdict on them,
  the same day: "Keep them".**
  - **The figure.** A body (an elliptic frustum from the feet, 30 cm across, to the shoulder line at 1.36 m, 43 cm across
    and 25 cm deep), the shoulders (the upper half of an ellipsoid on that line, 10 cm high) and a head (an ellipsoid
    17 x 21 x 19 cm sunk a centimetre into the shoulders, 2 cm forward), all scaled per figure: 1.51 to 1.91 m tall,
    1.71 on average, wider with height, a lean of up to 2.3 degrees sideways and up to 3.4 toward the stage (1.8 away),
    turned toward the stage's middle give or take 17 degrees. Every vertex carries its part (`part`: 0 the body, 1 the
    shoulders, 2 the head; the arms' own mesh 3 the right and 4 the left), the arms posed by the same per-figure motion
    on top of the instancing (the next item but three). Albedo per figure: mostly dark clothes (0.05 to 0.10), a fifth mid (0.12 to 0.20), one in twelve a
    light shirt (0.25 to 0.37); dark hair, now and then fair. Lit by the light buffer and the landings like the floor.
  - **The crowd.** About 3800 figures over the house's footprint, placed by a seed (the piece's `seed`, 7): a front row
    against the pit rail, rows back from it 0.54 m apart in the pit growing to 0.82 at the back and 35 % more at the
    sides, a slow noise breathing the spacing by +-22 % (patches of denser and looser crowd), every figure jittered off
    its row and pushed apart from its neighbours (nobody's feet within 0.25 m of anybody's). That is 3.6 a square metre in
    the pit, 2.2 in the middle, 1.7 at the back. Nobody stands within a metre of a camera preset held in the crowd (the
    `crowd` and `low` cameras: inside the footprint, under 3.2 m), and a figure whose head comes within 0.9 m of the lens
    (a moving camera) is not drawn.
  - **Drawn** as two instanced meshes of the same figures, shared out when the camera moves more than half a metre (both
    cameras while a cut dissolves): within 9 m of a camera at 14 segments around (322 triangles), beyond at 8 (120
    triangles; the first pass drew every figure at 8 and the heads near the low camera showed their facets). Both are
    drawn front to back from the house (the figures sorted by z) and before everything else, so depth rejects the floor
    and the figures behind before they are shaded. The motion is the vertex shader's, from a few uniforms a frame.
  - **The crowd's energy** (2026-12-06; the owner's brainstorm answer, 2026-11-28: "the crowd's bounce is subtle and
    everyone is in sync; vary the height and energy of the movement"; on starting it: "while we want to increase the
    energy, we definitely still want to tie it to the beat so that the crowd is _mostly_ in sync with a little
    variation to look organic"). The generated sheet says how hard the room moves, passage by passage
    (planner/src/rules/crowd.ts, the sheet's `crowd`: an energy, a share of hands up, a clap; `audience=0` writes
    none), and every move keeps to the beat grid (src/crowd.ts `MOVES`, `figureMotion`):
    - **Each figure its own**: a little early or late (-0.02 to +0.05 of a beat), its own size of move (0.8 to 1.2), its
      own keenness (`zeal`: the front rows and patches of the room most), the highest it jumps (10 to 30 cm by its
      zeal). Its drive is the room's energy by its zeal.
    - **The sway on the bar** where the music is quiet or the kit barely plays: over and back once a bar, up to 3
      degrees, the whole room the same way at once (its phase spread a little); hands held up sway with it, further.
    - **A bounce on every beat** as the energy lifts: down 5 cm just after the beat, up on the toes half a beat on.
    - **Jumps** that land on the beat from the front rows back as it peaks: a crouch on the floor, then the air as a
      body falls (G air^2 / 8, no higher than its own hop): 15 cm at 120 bpm, every other beat where a jump a beat
      would be a twitch (quicker than 0.36 s). At a drop four in five of the room jump; in a verse nobody does.
    - **Where the grid runs at twice the song's pace** (a third of the library's maps have such bars: Sandstorm's at
      its first drop, 0.22 s a beat against its 0.44) the bar bounces every other beat, at the song's own pace
      (`pulsesOf`).
    - **Hands up, fists and claps**: 45 % of the room raise an arm (three in ten until now); a share of hands puts up
      that share of them, the keen first (`rank`), and a call ripples through the room, each arm up in 0.45 s after
      its own delay (up to 0.7 s) and then held: up or down, never half way (a share held at a level first left part
      of the room with its arms out to the side for a whole chorus: `spike/crowd-energy-sly-sheet.png`). Fists pump on
      the beat as a figure drives (held up while it barely does); in a build the raisers with both arms clap over
      their heads on the beat, the fists meeting.
    - **The sheet's energy**: by class (still 0.15 to frantic 0.72), function (a chorus +0.2, a drop +0.38, a
      breakdown and an intro -0.2), level, the music coming round, the climax; a passage the kit plays in under half
      its bars sways at the most; a build climbs over its whole length and claps (to 0.8: the room jumps on the
      drop); the hole before a drop stills the room with its hands up; a drop lands at full. A change takes half a
      beat at the least, so a body moves from a bounce into a jump rather than through the floor. A hand-written
      sheet (the target shows) moves by the map as before: a bounce where the kick is steady, more and hands up where
      the song is at its loudest (`FALLBACK`).
    - **The beams' stop** solves the figures where they are drawn, as before (the jumps, the claps and the arms half
      way through a call against the 1 mm march), each figure's motion and raise worked out once a frame.
    - **Cost** (the free camera's bench, 81 places across the hall, 1440p, against 2026-12-04's): Sandstorm's climax
      worst p95 13.56 ms against 12.82 (11 m up over the crowd's front, looking back over it; that place's average 11.01
      against 10.51: half again as many arms), the places looking at the crowd 0.35 ms up at the median; Becoming
      Insane's 13.37 against 12.87 (its average the same, 10.79 against 10.83). Under the 16 ms line. The beams' stop:
      400 beams onto the crowd in 0.76 ms (each figure's raise kept for the frame: worked out a ray at a time it was 2.8).
    - **Seen** (`spike/crowd-energy-preview.mp4`: Sandstorm's clapping build into its drop, then Someone Like You's
      first chorus, both from the stage's edge over the front rows).
  - **Phones and lighters** (2026-12-06; the brainstorm's sketch, 2026-11-28: "in a ballad's big chorus ... part of
    the crowd raises phones ... more phones come up on the last chorus, then they go down ... rock ballads get
    lighters instead"; the owner then: "we might want to work on crowd energy and movement first actually, and then
    we can add the phones idea to that"). In a still or slow song's choruses a share of the raisers hold up a light
    (planner/src/rules/crowd.ts `PHONES`, the sheet's `phones` a cue and `lights` a sheet; `phones=0` writes none):
    35 % of them on the first chorus, more on each, 75 % on the last and the climax; down between. They come up over
    a room's while, not a second (the owner, 2026-12-07, of the first: "they all come up really fast, relative to how
    long it would actually take a group in a concert to get there"; src/crowd.ts `PHONE_RISE`, `phoneDelay`): each
    holder after its own delay, 7 % of them up a second into the chorus, 39 % by four seconds, 77 % by eight, all by
    eleven; down again over five; the hands keep their quick ripple. The phones' queue
    is the hands' from its other end (`phoneRank`): the keen put their hands up, the rest film, and a share is exact.
    A rock ballad holds up lighters (a rock genre at 0.4 and no less than its pop: in the owner's library Dream On,
    Rooster, Yellow, Livin' for You, Losing My Religion; Someone Like You, Jar of Hearts and My Immortal phones).
    - **The arm** that holds it (its right, or its left where only that one goes up: `phoneSide`) is posed as ARM's
      are (src/crowd.ts `HELD`: the phone high in front of the face, about 25 cm over the head; the lighter straight
      up), sways with the room (the lighters more), and its other arm comes down for it (`armUp`). The beams stop on
      that arm as they do on any (the 1 mm march, with phones and lighters up); the light itself stops none.
    - **The phone** (`PHONE`): 7 by 15 cm, upright in the hand, rocking with it, three in ten on their side; its
      screen toward the holder, a cool white (each its own brightness, a few warmer), brightest across its middle,
      lit as it comes up; one in five with the torch on, a point toward the stage. **The lighter** (`LIGHTER`): a
      plastic body in the fist, its flame a teardrop, orange at the edge and a yellow white in the core, flickering.
      The glows (the torch, the flame) face the camera and are drawn no smaller than `GLOW_LEAST` of the view, their
      light spread over it, so a far one neither vanishes nor twinkles (src/scene.ts `heldLights`: two meshes, one a
      kind, drawn only while a light is up or coming down).
    - **Cost**: nothing to measure (the free camera's bench, 81 places, 1440p, Someone Like You's last chorus with three in
      four of the raisers' phones up against the same moment with `phones=0`): the median place 0.00 ms apart, the worst
      p95 14.06 ms against 13.69 at the same place (off the stage's front, 6 m up, looking back over the crowd; its
      average 11.81 against 11.90); Losing My Religion's lighters 13.43 at the worst. Under the 16 ms line.
    - **Seen**: `spike/phones-crowd.png`, `spike/phones2-low.png`, `spike/lighters-fromstage.png`.
  - Fixed with it: the arms' shader timed a fist's punch and a clap by the grid's beat where the CPU (the beams' stop)
    timed them by the song's own (`pulseP`): on a double-time bar the drawn fists punched twice as often as the stop's.
  - **The motion until 2026-12-06** (the crowd's energy above replaced it). On each of the kick lane's hits a figure dips by up to 3.5 cm (at the hit's velocity, deepest 90 ms
    after it, mostly gone by 0.4 s), late by its own 0 to 80 ms; a fifth of them do not bob. On the drops a third of them
    lift by up to 9 cm, a hop between two kicks: the lift is where the song is at its loudest for itself (the map's
    momentary loudness ranked within the song, from the 80th percentile up to full at the 95th, so a loud master and a
    quiet one read alike) while the kick is steady (four hits in the last two seconds), rising over half a second and
    falling over one. Sandstorm lifts in its drops and nowhere in its intro or breakdown; Someone Like You, with no kick,
    neither bobs nor lifts. Under it all an idle sway of a degree sideways at 0.15 to 0.35 Hz, every figure its own, so a
    crowd is never still. `?crowdmove=0` holds them still; `__rig.crowdMotion({ bob, sway, near })` sets the gains.
  - **The arms** (2026-11-11, kept: "Keep them"). An arm is an upper arm (a capsule 29 cm long, 4.6 cm in radius) from
    the shoulder joint, a forearm (27 cm, 3.7 cm) from the elbow and a fist (a 4.6 cm sphere). Down it hangs inside the
    body, which is already as wide as a person with their arms at their sides, so it is neither drawn nor met by a beam:
    the arms show only when they go up. On the drops (the crowd's lift above) three in ten raise them, each at its own
    point in the lift (`armSeed`), eased: a third of them both hands up, nearly straight above the head (the upper arm 160
    degrees from hanging, the forearm bent on 8), the rest a fist pumped on each kick (the right, the left or both; the
    elbow out and the fist up between kicks, 118 and 46 degrees, punched straighter as the kick lands, 142 and 18, on the
    figure's own timing), every arm tilted 12 degrees toward the stage. Bare arms for most, a little lighter than the
    clothes (0.09 to 0.17), sleeves for the rest. The arms come from a random stream of their own, so every figure is built
    as it was before them. Drawn as their own instanced mesh of the raisers (1108 of the house's 3775), near (10 segments)
    and far (6) shared out with the bodies, posed in the vertex shader (`armPose`, `armJoints`; the per-raiser data in one
    interleaved instance buffer: five vertex buffers of their own would pass WebGPU's eight, which failed the pipeline in
    a first build and drew no arms). A first shape, straight 62 cm tubes at 25 to 50 degrees from upright on four in
    ten, read as a heap of pale sticks in the captures and was reshaped before the owner saw it: keep raised arms near
    upright, bent at the elbow, ending in a fist, and no lighter than the crowd needs. Beams land on the raised arms
    (the stop solves the two capsules and the sphere in the figure's frame, exact against the 1 mm march at a full drop).
    `?arms=0` keeps them down (the crowd as first judged). Cost: 0.2 to 0.3 ms of render while hands are up (Becoming
    Insane 238-239 on the crowd camera 7.74 / 8.14 ms against 7.63 / 7.89 with `?arms=0`; 225-226 7.05 / 7.27 against
    6.73 / 6.90), nothing while they are down. Every generated show with the arms (`spike/bench-generated.json`, 2640-2730
    MHz): the worst p95 9.76 ms (Children's curtain design, 92-95), the busiest passages' averages 0.15 to 0.8 ms over
    main's record of the same morning (Becoming Insane's crossfire design the most, 7.19 against 6.38, hands up in its
    drop), no show warned. `spike/crowd-arms-compare.png`: Becoming Insane's final drop from the
    crowd, mid and wide cameras and Children's lift from the crowd camera, without and with the arms.
  - **For the haze** the crowd is still a box (the third occluder; compiled into the froxel kernel only for a scene with a
    crowd, so the default scene's kernel is the signed-off one), its top now the figures' mean shoulder height, 1.46 m:
    the heads above it catch the glow.
  - **For a beam** it is what is drawn: `figuresHit` (crowd.ts) clips the ray to the crowd's box, walks a 1 m bucket grid
    of the figures, and takes the ray into each figure's own frame (its motion this frame undone, then its inverse
    frame), where the body is a circular cone once z is squeezed and the shoulders and the head are spheres once scaled:
    three quadratics, the nearest entering hit wins. Exact against a 1 mm march, still and moving; the drawn facets lie
    within 1.6 cm inside the surfaces the beams stop on. A beam that passes between the figures reaches the floor and
    lands among their feet, in the crowd all the same (a dot, the people around it lit). It costs what the old stop did:
    0.141 ms a frame for Becoming Insane's 268 beams at bars 225-227 against 0.134 on the lumps.
  - **The old mass** stays for comparing: `?crowd=lumps` (or the piece's `style: "lumps"`) draws the dark lumpy surface
    (a mean height with +-0.22 m of two-octave value noise at head-sized cells, skirted to the floor, albedo 0.08, ~20k
    triangles), its box at the mean height and the beams stopping on its own grid, as below. The bench takes it with
    `EXTRA=crowd=lumps`.
  - **Measured** (2026-11-11, the headless bench at 2700-2745 MHz, the finest grid with everything on, the figures against
    the old mass on the same build; GPU avg / p95 in ms): Children 99-106 on the wide camera 6.79 / 10.99 against 6.44 /
    10.68; Get Lucky 144-151 6.89 / 7.52 against 6.51 / 6.96; Becoming Insane 238-239 on the crowd camera 7.79 / 8.40
    against 7.46 / 8.05; Becoming Insane 225-226 (150 landings at once) 6.87 / 7.23 against 6.69 / 7.00. About a third of
    a millisecond, split between the render pass (the figures' small far triangles shade the light loop in part-covered
    quads) and the haze (its box 0.2 m lower). The old mass on this build matches main's numbers to the row's noise.
    Every generated show on the final build (`node scripts/bench-generated.mjs`, `spike/bench-generated.json`, 2610-2730
    MHz): the worst p95 is **10.83 ms** (Amaranth's web design, 70-73; its average 8.75 against main's 8.43), under the
    owner's 12 ms; every busiest passage's average is 0.2 to 0.8 ms over main's record of the same morning (Children
    99-106 6.60 / 10.38 against 6.18 / 10.40; Vagrant Story 10-16 the most, 6.47 against 5.64), every show bound without
    a warning. `spike/crowd-sea-compare.png`: Becoming Insane bar 106 from the four house cameras, the old mass beside
    the figures.
  The default scene has no crowd: its captures are untouched.
- **Lasers land on the crowd** (docs/SHOW-LANGUAGE.md decision 12, 2026-11-09; on the figures since 2026-11-11, the
  item above: what follows describes the old mass, and holds for the figures but for the stop). Until then a beam stopped where
  it entered the crowd's box, up to 0.22 m above a dip in the drawn heads and with nothing drawn at its end, and
  the laser cores were drawn over everything, so a beam aimed at the crowd looked cut off in mid-air (the owner,
  on the Sandstorm show: "we shouldn't ever have lasers that end before they hit something"; lasers pointed down
  at the crowd are wanted). Three changes, all compiled in only for a scene with a crowd (the default scene's
  shaders and captures are unchanged):
  - **The stop.** `beamEnd` (rig.ts) stops a beam on the crowd's drawn surface: `crowdHit` walks the mesh's own
    grid (`crowdField`, the same lumps and vertices scene.ts draws) cell by cell and solves each triangle's plane,
    and a beam entering through an edge below the surface stops on the skirt there (the deck's level beams on
    the front row, 3.7 m out, facing the stage). Exact on the mesh: 0 mismatches against a 1 mm march over 20,000
    random rays. `beamEnd` also says what a beam ends on (`floor`, `wall`, `crowd`, or `none`, the length cap).
  - **The landing.** Every lit beam that ends on the crowd is recorded (`HitBuffer`, lights.ts) and drawn: a dot
    in its colour (`CrowdHits`, beams.ts: a 4.5 cm hot spot that keeps about two pixels across at any distance, a
    soft halo, dimmer on a face turned from the camera, a slight flicker for people moving) and the heads around
    it lit in its colour (the crowd's material, scene.ts: the beam's own stripe over the heads it grazes on its
    last 1.5 m, 12 cm wide, and a 60 cm pool). A fan landing reads as a row of points on the heads.
  - **The occlusion.** The laser cores, sheets and dots are drawn in a pass of their own after the haze, which had
    no depth of the scene. They now read the scene pass's depth at their pixel and fade where an opaque surface
    is in front (`FxOcclusion`, beams.ts, a 5 cm bias), so a deck fan into the pit, seen from the house, is hidden
    by the front rows instead of drawn over them, and a beam ending on the LED wall's foot behind the crowd no
    longer shows across it. The glow in the haze was always occluded. A camera parked behind a solid thing now
    sees it in front of the beams: the `aerial` preset sat behind the back truss's scenic cover, which hid most of
    the stage from it, so on the owner's word ("Move it to see the stage", 2026-11-09) it moved under the house
    trusses, just in front of that cover (scenes/README.md, "Cameras"; `house-aerial-compare.png` shows the old place,
    a move forward at the same height, which the middle truss's cover still blocks, and the new place). The target
    shows still never use it.
  Switches: `?hits=0` and `?occlude=0` (or `__rig.features({ hits, occlude })`) for A/B; `__rig.hitLook({ dot,
  sparkle, stripe, pool })` sets the landing's gains (1, 0.3, 1, 1 as built); `__rig.landings()` lists the frame's
  landings. The bench's feature sets `hits-off`, `occlude-off`, `hits-dot` (the dot alone) and `hits-heads` (the
  lit heads alone) take the variants. `crowd.test.ts` checks the stop against a brute-force march, the field
  against the mesh, the recording against every beam that lands, and every target show for a beam in mid-air.
  Measured on Becoming Insane at the 480 grid, two passes each, 2700-2745 MHz: its reference bars 238-239 at 7.46
  and 7.50 ms GPU against main's 7.43 and 7.49; bars 225-226, where the house trusses land about 150 beams at once,
  6.50 and 6.71 against 6.45 and 6.60 (`spike/bench-house-landing-bi238.json`, `-bi225.json`, and `-main` for main):
  within the rows' noise. The default scene's four reference frames (`SHEET=one-heavy`, bars 130, 134, the sweep,
  the crowd camera) taken on main's code and on this code are byte-identical. Captures, each with its `-before`
  twin from main (2026-11-09): `house-landing-bi106-480.png` (Becoming Insane bar 106, the house trusses' fans
  landing on the front rows as dots), `house-landing-bi106-crowd-480.png` (the same from the crowd camera: the beams
  ending on the LED wall's foot no longer drawn across the front rows), `house-landing-bi229-480.png` and
  `house-landing-lmr75-480.png` (the deck's fans into the front row, which were drawn over the crowd from the house
  and are now behind it).
- **Laser emitters on the centre truss and the side pillars** (the owner, 2026-11-10: "there are no laser emitters on the
  center truss nor the side pillar trusses, so the lasers only come from above or below, never straight ahead or from the
  sides of the stage"; the side walls' lasers stay off). `laser-mid` is a row of five standing on the mid upstage truss
  (6.9 m, in front of the LED wall), its fans straight ahead out through the portal; `laser-pillar` one standing on each
  portal leg's downstage face at 5.75 m, its fans across the stage (upright, rolled 90 degrees, they read from the house as a
  crossing gate; flat they read as two lines). The owner confirmed both places on captures before they were built. Their
  emitters are in frame from every camera preset (the roof's are in the wide shot's alone). A beam from them ends like any
  other (`beamEnd`): on the deck, on the LED wall, landing on the crowd (the centre row's `floor` comes down on the middle
  of the house, the pillars' on its front half) or out of the room; `crowd.test.ts` checks the emitters tour for a beam
  in mid-air and that the roof's curtain lands. The house now has 40 laser heads and 396 beams at the fan defaults. The
  six target shows and the tours from before never light them (evaluated four times a second, whatever group a cue
  names: their `lasers` cues are strobes on the lit fans and blackouts, which leave a dark mount dark); the rig's own
  showcases that light the whole `lasers` group (`showcase-house`, `showcase-language-house`) light them too, as they
  did the laser bar. The library casts them as `centre-lasers` and `pillar-lasers` (planner/README.md, "Laser emitters
  on the centre truss and the side pillars, and the big designs"). **The centre row pointing down** (the owner,
  2026-11-11: "i didn't see the center truss lasers pointing down very often"; planner/README.md, "The centre row pointing
  down"): no rig change; the row's own `floor` and `at-stage` and plain tilts past 90 bring its beams down onto the house
  and the deck, where `beamEnd` stops them as it stops any other. `scripts/centre.ts` (`npx tsx scripts/centre.ts [slugs]
  [--seed n]`, or `--sheet <name>`) reports, for each generated show as the rig evaluates it, how much of the song the row
  is lit and how much of that most of its lit beams end on the deck or the crowd, with the stretches by bar;
  `crowd.test.ts` holds the centre-down tour (`cues/library-down-house.json`) to no beam in mid-air and the row landing on
  both, and `generated.test.ts` every fast and frantic generated show to three stretches down and a quarter of the row's
  lit time.
- **Scenic covers** (`panel` piece): flat quads in a print colour, lit by the beams that hit them and faintly
  from within, placed above the house trusses in the house scene (photo 5's printed truss covers, as simple
  panels). **Per-cluster aim families** (`families` on a cluster) let a cluster carry its own point or direction
  for a job where the scene's family makes no sense from where it hangs (the back truss's `over-crowd`).
- **Lasers as room fixtures.** A laser lane is a mount anywhere in the volume: a position, a pan axis and
  an aim (`mountFrame(up, fwd)` builds the frame; the mirror rule still gives the right member), a beam
  count per fan and a beam radius in metres. Four positions, all driven by the same `lasers` cues (pan 14 to
  30 inward, tilt 78 to 70, spread 0 to 36): each mount's frame decides where those land in the room.
  `lasers` stands at the upstage corners fanning toward the house (9 beams, 6 cm); `laser-floor` sits on the
  apron with its pan axis horizontal, so tilt tips the fan upstage and pan leans it inward: symmetric Vs
  rising from the deck and crossing above the performers (7 beams, 9 cm); `laser-over` hangs from the house
  truss over the audience aimed back at the stage, tilt 78 reaching the wall mid-height and tilt 70 the
  upstage deck (15 beams, 5 cm); `laser-side` hangs on the FOH towers at mid-height aimed across the house
  and a little upstage, low beams over the heads that cross on the centre line (7 beams, 5 cm). A beam
  passing over the LED wall keeps going (the wall clips beams only within its rectangle; there is sky over
  the portal). Each cull tile lists up to 63 laser beams (31 before the house rig, whose 280 beams cross
  densely near a fan's apex and in the lattice).
- **Cue sheet** (engine in [src/cues.ts](src/cues.ts); the planner's `maps/<slug>.cues.json` by default, the
  hand-written `cues/*.json` by name): `{ bar, beat, fixtures, action, params, duration_beats, easing }` keyed
  to a beat grid: the schema 1.0 map's own bars (`maps/<slug>.json`, served by the dev server at request time)
  for the planner's sheets, the pilot-grid fixture `src/data/one.grid.json` (bars 120-145 of
  `maps/one.medium.json`) for the hand-written ones, which say so in their `map` field (`one.medium`).
  **Mechanical** actions (`aim` by `job` + `fan` or pan/fan/tilt, `zoom`, `laser` job/spread or
  pan/tilt/spread, camera `creep`) *arrive* on their beat: the move starts `duration_beats` earlier, and if
  the class slew needs longer the start is pulled earlier still (inertia extends durations, never delays an
  arrival; over-constrained cues are reported as warnings); an aim marked `preset: true` is the pose the
  pair holds before the song. **Electronic** actions (`intensity`, `colour`, `pulse`, `accent`, `texture`,
  `wall`, `haze`, camera `cut`) *fire* on their beat and fade over `duration_beats`. Easings are monotonic
  (no overshoot). `accent` is the snare hit: the lit level x (1 + `gain`), released over the cue's duration
  (a dark class stays dark; overlapping accents do not add). `texture` is the hats on the wash: a mirrored
  chase across each cluster's pairs at `rate` hits per beat, the resting pairs dipped by `depth`. The
  camera's `creep` names a preset and `toward`, the fraction of the way to its look point, so the scene's
  preset decides the positions; and where the preset has a dolly track or a crane (`rig/scenes/README.md`,
  "cameras"), `track` (-1 to 1) and `lift` (0 to 1), how far along and up it travels, its look kept (2026-11-21:
  a cut that names neither lands on the preset's own place, a move that names neither keeps where the shot went). `pulse` is the beat pump:
  intensity decays from each hit (instant attack) or the fan breathes with a smooth bump (zero velocity at
  both ends), `subdivision` hits per beat phase-locked to the map's beats — kick on sixteenths is
  `subdivision: 4`. The `laser` action also takes `beams` (per fan), `width` (beam radius, m) and
  `colours` (a list of hex strings or rgb triples cycled along the fan: per-beam colour; a single `hex`
  clears it). The `haze` action takes `density` and the structure: `structure` (0 = uniform), `scale`
  (metres) and `wind` (m/s); the look block's `haze_noise` sets their start values and `laser_power` the
  lasers' radiant power. The `grade` action (2026-11-15, `fixtures: ["grade"]`) moves the picture's grade over the
  cue's beats: `laser_power`, `bloom` (the bloom's strength) and `exposure`, each starting at the look block's value;
  the page applies each as a share of that value under its own slider, so a sheet with no grade cue is drawn exactly
  as before and the sliders trim what a sheet does. The exposure moves the whole picture, the wall and the stage with
  the beams: it takes four beats and more to arrive (a quicker one is refused with a warning) and is held to 0.7 to
  1.4. The debug readout's second line says what the air and the grade are now. The show language's additions (2026-11-08: `shape`, `strobe`, `chase`, colour chases, the
  laser formations and masks, the `blinder` and `focus` jobs, the wall's programmes and light, and looks,
  programmes and sections) are under [The show language](#the-show-language). The demo sheet adds three cues at bar 127 colouring the new positions (floor
  red/white, overhead cyan, sides a cyan/violet/blue family); every original cue is unchanged.
- **Froxel haze** ([src/volumetrics.ts](src/volumetrics.ts)): three TSL compute passes per frame on a
  frustum-aligned grid stored in rgba16f `Storage3DTexture`s.
  Pass 0 culls the laser beams and the spot/wash cones per 8x8-column tile: each tile is a pyramid from the
  camera through its screen rectangle between the near and far planes, each beam segment (widened by its
  radius and two filter widths) is clipped against the six planes, and the survivors' indices go into the
  tile's laser list (up to 31); each cone is clipped the same way (the cone cull, next bullet) into the
  tile's cone list, which has room for every light. A beam is a line, so it touches a few percent of the
  tiles, a spot cone a few percent more: the scatter pass tests a handful of lights per column whatever the
  light count.
  Pass 1 gathers the tile's cones at every froxel: for each light it finds where the froxel column's ray
  passes closest to the beam axis, the chord the ray cuts through the beam there, and the fraction of the
  slab's depth inside that chord, and stores the cone's core value at the closest point times that fraction
  (an exact box filter along the ray, so a beam heading toward the camera stays continuous across slices
  instead of beading); laterally the cone is band-limited to one froxel column with energy conservation and
  its soft edge held to two columns. Then 1/d², extinction to the light, Henyey-Greenstein phase toward the
  camera; nothing scatters below the floor or behind the LED wall's rectangle. Then the tile's laser beams
  with the same chord: cylinders of constant radius widened to two columns (energy conserved: the beam's
  power divided by the widened cross-section) with a smooth lateral taper, no 1/d² (a collimated beam),
  extinction along the beam, the phase function toward the camera, soft ends where the beam starts and
  where it meets the floor or wall. Last, the density: the haze's sigma, times a drifting two-octave Perlin
  field when the structure amount is above zero (the branch is skipped at zero, so the uniform haze is
  exactly the signed-off one); the stored value is `[S * sigma * albedo, sigma]`.
  Pass 2 integrates each column front to back (Frostbite's analytic per-slice in-scatter + transmittance),
  so the patchy density also patches the extinction. The composite samples the integrated grid trilinearly
  at each pixel's depth: `scene * T + L`. Depth slices follow a power law so they are thinnest where the
  stage is. Haze density and structure are show parameters (cues).
- **The cone cull** (pass 0, the engine lever for the house rig of [docs/RIG-DESIGN.md](../docs/RIG-DESIGN.md)):
  the scatter cost scales with the lights that reach a tile, not the lights in the rig. The test is
  conservative by construction, so the image is the unculled gather's. A froxel only takes light from a cone
  where its sample point is within the band-limited radius of the axis, `perp < sqrt((along tanA)² + fl²)`
  with the lateral filter `fl` at most one column at the far plane (`rd = far * colAngle`, 18 cm on the
  480 grid at 48°, plus 5 cm of slack for float error). Every such point lies inside the disc-swept shape
  `R(t) = rd (1 + tanA) + t tanA` about the axis for `t >= -rd` (the part behind the lens covers the small
  sphere the `along` clamp lets through). That shape is clipped against the tile pyramid's four side planes,
  the near and far planes, and the floor plane lowered by one slab (nothing below the floor scatters, tested
  at the slab centre), Cyrus-Beck style: because the disc radius grows linearly, each plane gives a linear
  condition in `t` (`dot(n, P) + off + R(t) s + t dot(n, A) >= 0`, `s` the disc's extent along the normal),
  and the tile keeps the light iff the surviving interval is non-empty. Clipping plane by plane can keep a
  cone that misses the pyramid past an edge, never drop one that reaches it. The cone list is sized to the
  light buffer, so it cannot overflow (the laser list is capped at 31 and can). With the cull on, the scatter
  pass maps one 64-thread workgroup to one tile at one depth slice: every thread of a workgroup walks the
  same cone and laser lists, so the loop bounds are uniform and the list reads are broadcast, and the last
  tile row of a grid that is not a multiple of 8 is guarded. With the cull off (`?cull=0`) the pass is the
  signed-off kernel, unchanged, linear froxel order, every cone at every froxel: the A/B reference. Proof,
  below under Measured: captures at bars 130 and 134 and the mid-sweep frame are byte-identical either way.
- **Stress mode** (`?stress=96`, or `stress` in a bench feature set; [src/lights.ts](src/lights.ts)): the
  light buffer carries 128 slots; `stress(n)` lights `n` cones in all by copying head `i mod 57` into each
  spare slot with its aim tilted 3 to 9 degrees in a direction fixed per slot (deterministic), and the shaders
  loop over the lit count, so the froxel pass and the floor see a house-rig light count with the scene files
  and the rig untouched. The copies sit on their heads, so each adds a real cone's footprint to the tiles it
  crosses: the house-rig case before the house rig exists.
- **Fallback** ([src/beams.ts](src/beams.ts)): additive soft-cone instanced meshes with scrolling noise,
  HG phase and extinction, from the same pair state. Lasers are thin camera-facing quads in every mode (the
  sharp core; the quad is at least 13 cm wide and twice the beam radius for thick beams), written from the
  same per-beam values the haze reads, so the core and its glow sit on the same line. Emitters render in a
  pass of their own after the fog composite (with their own extinction), because the composite only knows
  the opaque depth behind them.
- **Bloom** (three's `BloomNode`), ACES tone mapping, **camera** with one creep (wide → in, landing on the
  cut) and one **cut** (to the low preset on the downbeat after the 2/4 bar), then another creep. Presets:
  `wide`, `mid`, `low`, and `crowd` (in the house at head height, 17 m from the apron, looking up through
  the lattice toward the stage, 68° fov: the overhead lasers pass behind and above it, the side pair beside
  it). The creep and cut rules do not change for the new preset.
- **Overlay**: CPU frame interval and JavaScript time, GPU render and compute pass times from WebGPU
  timestamp queries, froxel count, cone and laser-beam counts, cull tiles, haze density and structure.

## Measured

RTX 4070 Ti (adapter `nvidia / lovelace`), Chrome headless with the frame-rate limit off, 2560x1440,
bar 134 of the show playing (every lane lit, all 76 laser beams on and in the haze, structure 0.7), 4 s per
row. GPU times are timestamp queries (render = scene + emitter + bloom + composite passes; compute = the
cull, scatter and integrate passes). `spike/bench.json` has the raw numbers. The `features` column says
which of the post-decision features are on: `all` is the show as built (the cone cull on), `no-laser-haze`,
`no-structure` and `none` switch the lasers in the haze or the structured haze off so each one's cost is a
difference of rows, `cull-off` gathers every cone at every froxel (the scatter kernel as it was signed off),
`stress-96` lights 96 cones (the house-rig count: the rig's 57 plus 39 jittered copies) and
`stress-96-cull-off` does both.

<!-- bench-table-start -->
| mode | froxel grid | features | fps | CPU frame avg / p95 (ms) | GPU total avg / p95 (ms) | GPU render | GPU compute |
|---|---|---|---|---|---|---|---|
| froxel | 160x90x64 | all | 688 | 1.45 / 3.00 | 0.75 / 0.80 | 0.50 | 0.25 |
| froxel | 240x135x96 | all | 580 | 1.72 / 3.10 | 1.06 / 1.33 | 0.55 | 0.51 |
| froxel | 320x180x128 | all | 422 | 2.37 / 3.90 | 1.61 / 2.12 | 0.52 | 1.09 |
| froxel | 320x180x128 | no-laser-haze | 456 | 2.20 / 3.80 | 1.45 / 1.59 | 0.54 | 0.91 |
| froxel | 320x180x128 | no-structure | 473 | 2.11 / 3.70 | 1.41 / 1.63 | 0.53 | 0.88 |
| froxel | 320x180x128 | none | 525 | 1.90 / 3.50 | 1.22 / 1.52 | 0.57 | 0.65 |
| froxel | 320x180x128 | cull-off | 255 | 3.91 / 5.40 | 2.96 / 3.10 | 0.52 | 2.44 |
| froxel | 320x180x128 | stress-96 | 359 | 2.79 / 4.40 | 2.01 / 2.45 | 0.69 | 1.32 |
| froxel | 320x180x128 | stress-96-cull-off | 183 | 5.45 / 6.90 | 4.33 / 4.72 | 0.69 | 3.64 |
| froxel | 480x270x160 | all | 229 | 4.36 / 6.00 | 3.39 / 3.55 | 0.57 | 2.82 |
| froxel | 480x270x160 | no-laser-haze | 264 | 3.78 / 5.30 | 2.88 / 3.01 | 0.55 | 2.33 |
| froxel | 480x270x160 | no-structure | 296 | 3.38 / 5.20 | 2.59 / 3.42 | 0.53 | 2.06 |
| froxel | 480x270x160 | none | 317 | 3.15 / 4.70 | 2.26 / 2.53 | 0.54 | 1.72 |
| froxel | 480x270x160 | cull-off | 116 | 8.63 / 9.70 | 7.23 / 7.56 | 0.72 | 6.51 |
| froxel | 480x270x160 | stress-96 | 206 | 4.84 / 6.50 | 3.86 / 4.61 | 0.80 | 3.06 |
| froxel | 480x270x160 | stress-96-cull-off | 81 | 12.32 / 13.10 | 10.18 / 10.22 | 0.83 | 9.36 |
| cones | - | all | 720 | 1.39 / 2.60 | 0.76 / 0.83 | 0.76 | 0.00 |
| none | - | all | 960 | 1.04 / 2.30 | 0.44 / 0.45 | 0.44 | 0.00 |
<!-- bench-table-end -->

<!-- bench-costs-start -->
At the 480 grid with everything on the GPU frame is **3.39 ms** (it was 7.18 ms before the cone cull), at the
320 grid 1.61 ms. The cone cull, the engine lever for the house rig, measured as rows with the cull on and
off at the two light counts (the `stress-96` rows light 96 cones, the house-rig count of
[docs/RIG-DESIGN.md](../docs/RIG-DESIGN.md)):

| cone lights (bar 134, 76 laser beams lit) | 480x270x160 culled | 480 unculled | 320x180x128 culled | 320 unculled |
|---|---|---|---|---|
| 57 (the rig: 49 spots + 8 washes) | **3.39 ms** (compute 2.82) | 7.23 ms (compute 6.51) | **1.61 ms** (compute 1.09) | 2.96 ms (compute 2.44) |
| 96 (stress mode) | **3.86 ms** (compute 3.06) | 10.18 ms (compute 9.36) | **2.01 ms** (compute 1.32) | 4.33 ms (compute 3.64) |

Unculled, a lit cone costs about 0.076 ms at the 480 grid (the 57 to 96 difference over 39 lights), so the
96-head house rig alone would have spent 10 ms; culled, the marginal cone costs about 0.012 ms (a sixth) and
the frame with 96 cones, 76 laser beams and the structured haze is 3.9 ms against the rig design's budget of
about 11 ms. The cull pass itself is in the compute column and is not measurable against the row-to-row
noise (2040 tiles testing 96 cones against 7 planes each). The render column grows with the stress copies
(0.57 to 0.80 ms): the floor material shades every lit cone, which a real 96-head rig pays too. With the cull
on, each feature's cost as the difference between rows:

| feature (bar 134, 76 laser beams lit) | 480x270x160 | 320x180x128 |
|---|---|---|
| lasers in the haze (cull pass + the tile's cylinders per froxel) | 0.51 ms | 0.16 ms |
| structured haze (two Perlin octaves per froxel, skipped at amount 0) | 0.80 ms | 0.20 ms |
| both together | 1.13 ms | 0.39 ms |

The `none` row (2.26 ms at the 480 grid) is what carrying the froxel walk, the composite and the culled cone
gather costs with the two features off; before the cull it was 5.99 ms, against the signed-off 5.04 (the
laser loop and the noise compiled in lowered the cone loop's occupancy). Row-to-row noise is about 0.1 ms
(4 s rows), so the 320-grid differences are indicative only.

**The cull changes nothing in the image.** `node scripts/pixdiff.mjs` over 1440p captures taken with the
cull on and off (`SHOT_LIST=...:all` against `...:cull-off`) at bar 130 (`bar130-froxel-480`), bar 134
(`bar134-froxel-480`, the busiest frame) and the mid-sweep frame (`bar135-sweep-froxel-480`, beams moving
toward the camera): max difference 0/255, mean 0, 0 pixels differing, all three pairs byte-identical PNGs.
The culled captures are also byte-identical to the captures committed before the cull existed, and
`npm run bench` regenerating every capture in `spike/` with the cull on left `git status` clean. The check is
sensitive: a deliberately broken cull that drops every odd light changes 83% of the pixels (max 213/255), and
the unculled captures taken through the same switch match the committed ones to the byte, so the switch is
real.
<!-- bench-costs-end -->

Two caveats on measuring. The Claude desktop app's browser pane paces frames at ~11 ms whatever the
renderer does (and pauses when hidden), so numbers read there are the pane's, not the renderer's; the
headless bench and a normal Chrome window are the truth. And a one-off 20 s stall on first load is WGSL
pipeline compilation (the 57-light loops), not a frame-time problem.

### Scenes

One row each at the 480 grid with everything on, 4 s, bar 134, the same session and machine state (nothing
else on the GPU), after the layout moved from literals to the scene file. The pre-scene-file code (commit
1e17d5b, served from a scratch copy) benched in the same session gives the control row: the scene file costs
nothing measurable (the compute passes do not read it), and the default scene's two reference frames
(`bar130-froxel-480.png`, `bar134-froxel-480.png`) re-captured through the scene file are **pixel-identical**
to the committed captures and to a capture of the pre-scene-file code taken in the same session.

<!-- scene-table-start -->
| scene | heads (cones in the fog) | laser beams lit | fps | CPU frame avg / p95 (ms) | GPU total avg / p95 (ms) | GPU render | GPU compute | raw |
|---|---|---|---|---|---|---|---|---|
| `house` (the house rig, below) | 121 (96) | 280 | 146 | 6.83 / 8.50 | 5.46 / 6.10 | 0.94 | 4.52 | `spike/bench-house.json` |
| `default`, after the house-rig engine changes (cull on) | 65 (57) | 76 | 233 | 4.28 / 5.30 | 3.26 / 3.89 | 0.60 | 2.66 | `spike/bench-scenes-default.json` |
| `default`, before the cone cull | 65 (57) | 76 | 111 | 9.04 / 9.90 | 7.21 / 7.26 | 0.71 | 6.50 | not kept |
| `default`, pre-scene-file code (control) | 65 (57) | 76 | 111 | 9.00 / 9.80 | 7.13 / 7.28 | 0.66 | 6.47 | not kept |
| `club` | 20 (16) | 32 | 218 | 4.58 / 6.10 | 3.37 / 3.50 | 0.37 | 3.00 | `spike/bench-club.json` |
<!-- scene-table-end -->

The pre-cull default row is within the 0.1 ms row-to-row noise of the control and of the 7.18 ms table above,
and the default row after the house-rig changes (the beam class, the crowd test compiled out, the 63-beam tile
list) is within noise of the 3.39 ms cull row. A measuring caveat found on the way: a Claude desktop
browser-pane tab left on the rig page keeps rendering while the headless bench runs and moves rows by 0.3-0.5
ms; point the tab elsewhere first. The club's cost is the design doc's rule in action: the scatter pass loops
over the lit lights, so a smaller room is cheaper by its light count, whatever hangs in it.

## The house rig

[scenes/house.json](scenes/house.json) is [docs/RIG-DESIGN.md](../docs/RIG-DESIGN.md) laid out: an arena 48 m
wide, 40 m deep from the apron and 18 m high around the spike's stage, **96 heads in the design's twelve
clusters** (72 spots, 16 of the new `beam` class, 8 washes; `deck-floor`, `portal`, `portal-wash`, `mid`,
`high`, `towers`, `portal-beam`, `house-a/b/c` on three house trusses over the crowd, `house-beam`, `foh`),
**25 laser projectors in six clusters** (`laser-top` on the portal top, `laser-floor` on the apron, `laser-high`
over the wall, `laser-house` under the three house trusses aimed back at the stage, `laser-wall` on the side
walls at two heights, `laser-foh` behind the camera; 280 beams at the fan defaults, every job reachable by
lasers from at least two places in the room), the **crowd** from the pit rail to the back wall (a mass then; figures since 2026-11-11), three
scenic covers above the house trusses, and six camera presets (`wide`, `mid`, `low` over the heads, `crowd`,
`aerial`, `side`). **The laser bar** (2026-11-08, for the Sandstorm show): eight more laser heads along the deck front at
floor level, six beams each (`laser-bar`; 33 laser heads in seven clusters, 328 beams at the defaults), whose over-crowd
skims the front rows at 20 degrees (2026-11-09; 42 until the rig drew beams landing on the crowd); sheets that name only their own clusters leave it
dark. [scenes/README.md](scenes/README.md#house) has every position and every change from the
design's strawman with its reason. Two sheets: [cues/one-heavy-house.json](cues/one-heavy-house.json), One's
heavy section written against clusters and jobs only (no pan or tilt anywhere) with every cluster and every
laser lit from bar 134 to the end of the loop, and [cues/showcase-house.json](cues/showcase-house.json), the
tour: every cluster and every laser mount in turn over bars 121-138, then the four reference looks, the build
and the finale. `?scene=house`, `?scene=house&sheet=showcase-house`.

**Measured** (`SCENE=house`, the show at bar 134-135: 96 cone lights, 280 laser beams in the haze, structure
0.7, haze 0.05/m, 4 s rows, same machine and session as the default row above; `spike/bench-house.json`):

<!-- house-table-start -->
| mode | froxel grid | features | fps | CPU frame avg / p95 (ms) | GPU total avg / p95 (ms) | GPU render | GPU compute |
|---|---|---|---|---|---|---|---|
| froxel | 480x270x160 | all | 146 | 6.83 / 8.50 | **5.46** / 6.10 | 0.94 | 4.52 |
| froxel | 480x270x160 | cull-off | 72 | 13.91 / 14.50 | 11.62 / 11.82 | 1.02 | 10.60 |
| froxel | 320x180x128 | all | 238 | 4.20 / 5.80 | **3.01** / 3.35 | 0.88 | 2.13 |
| froxel | 320x180x128 | cull-off | 140 | 7.13 / 8.50 | 5.68 / 5.99 | 0.81 | 4.87 |
<!-- house-table-end -->

Against the design's budget of about 11 ms of GPU per frame with everything lit: **5.5 ms at the finest grid**
(half the budget; 6.1 ms at the 95th percentile), 3.0 ms at the 320 grid, and the CPU side at 6.8 ms (the
frame interval at 146 fps with the frame-rate limit off; the JavaScript update of 121 heads and 280 beams
is the growth over the default's 4.3 ms). The cull is what pays for the rig: unculled the same frame is 11.6
ms, at the budget. Against the stress-mode prediction (3.9 ms for 96 jittered copies of the spike's cones
with 76 beams) the real rig costs 1.6 ms more: 280 beams instead of 76 in the per-tile laser loop (the
beams cross densely near every fan's apex), 96 real cones that reach more tiles than copies of 57 do, the
crowd mesh and the panels in the render pass (0.94 ms against 0.80). The 480 grid is the default; the 320
grid stays the reserve knob.

**Captures** (1440p, in [spike/](spike/), prefixed `house-`):

- `house-bar134-wide-480.png` — the bench frame from the wide camera: everything lit; the green portal-top
  fans and the blue-white high pair to the sky, the cyan house-truss fans converging on the stage, the
  cyan/violet/blue side-wall canopy across the room, the magenta FOH pair passing the camera, the red/white
  floor Vs, the spots under it all. `house-bar134-wide-320.png` is the same frame on the 320 grid.
- `house-bar134-crowd-480.png` — the same bar from the crowd camera: the crowd mass in silhouette in the
  foreground, the floor Vs rising from the deck ahead, the lattice crossing overhead.
- `house-bar135-froxel-480.png` — the busiest bar from the sheet's own camera (the low preset over the
  heads after the cut): every fan breathing, every cluster on sixteenths.
- `house-bar130-froxel-480.png` — the quiet frame: the portal red down onto the deck, the deck line blue low
  over the heads (the crowd's front lit blue), the white portal shafts rising to the sky, the first house
  truss warm at the stage, washes on the deck.
- `house-tour-beam-class-480.png` (bar 125 of the tour) — the beam class alone: eight narrow white shafts
  straight up out of the portal over the red portal spots.
- `house-tour-deck-over-crowd-480.png` (bar 122) — the deck line's blue beams low over the heads from the
  wide camera, the crowd's silhouette edge against the glow.
- The four reference looks from the tour: `house-look-mono-lattice-480.png` (bar 139, the aerial camera, re-taken
  2026-11-09 from its new place under the house trusses:
  every laser blue-white, the mono lattice of `armin-arena-lattice`), `house-look-two-colour-480.png` (bar
  140, the crowd camera: amber spot fans at the stage behind cyan lasers over the heads,
  `subtronics-ceiling-lasers`), `house-look-rainbow-fans-480.png` (bar 141, wide: every fan multicoloured
  leaving the stage upward, `festival-rainbow-fans`) and `house-look-sparse-480.png` (bar 142, the low
  camera: one white pair straight down and four thick red beams from the outer floor pair,
  `club-thick-beams-led-triangle`).

**The default scene is untouched.** With the engine changes in (the beam class in the class tables and the
light-buffer order, the crowd occluder compiled into the froxel kernel only when a scene has one, the laser
tile list at 63, the floor's light loop shared with the crowd and the panels), the four default captures
`bar130-froxel-480`, `bar134-froxel-480`, `bar135-sweep-froxel-480` and `bar134-crowd-480` re-taken through
`SHOTS_ONLY=1` are **byte-identical** to the committed PNGs (`node scripts/pixdiff.mjs`: max difference 0/255,
0 pixels differing, and `cmp` agrees), and the same four taken from the pre-change code at the start of the
session were byte-identical to the committed ones too, so the committed captures are the before and the after.

## The planner's show

Step 4 of the design's order of work (docs/RIG-DESIGN.md): the rig plays the planner's whole-song cue sheet
through the scene binding, and the hand-written sheets retire to `?sheet=<name>`. `?scene=house&track=one`
plays `maps/one.cues.json` (901 cues, 13 camera cues, 14 looks; `node planner/src/cli.ts one` rewrites it) on
the house, from the first gridded bar (21.2 s) to the last (447.5 s), in sync with the mix when the audio box
is ticked.

- **The grid comes from the map.** The rig builds its beat grid from `maps/<slug>.json` (every bar with beats,
  fetched from the dev server at request time, so re-running the planner and reloading is the whole loop) and
  the planner's sheet is keyed to those bar indices, so the two agree by construction. **Decision: the
  pilot-grid fixture `src/data/one.grid.json` stays, for the hand-written sheets only.** They are keyed to the
  pilot's medium map (bars numbered 12 above `maps/one.json`, a 2/4 bar the schema 1.0 map re-voted as 3/4,
  beats up to 0.45 s off at the section start) and say so in their `map` field (`one.medium`); re-keying them
  would move every arrival and invalidate the golden test that pins the engine's output to the literal rig's
  at nine song times, for sheets that are now reference material rather than the show. A hand-written sheet
  keyed to a schema 1.0 map (`map: "maps/<slug>.json"`) works too; the fixture is the only pilot grid the rig
  knows.
- **The role map.** The planner's roles (`truss`, `deck`, `floor`, `towers`, `wash`, `laser`) resolve through the
  scene file's `roles` block ([scenes/README.md](scenes/README.md#roles)): on the house, `truss` is the portal
  truss and the two house trusses over the crowd (26 spots: the frame), `deck` the mid and high upstage trusses
  (over-crowd from behind the band is the money shot), `floor` the deck line's rising fans, `towers` the portal
  legs, `wash` the portal washes, `laser` the stage-top, house-truss and FOH mounts (13 projectors, 174 beams).
  A role's clusters list every job the planner asks of it, so the sheet binds with no warnings; a scene without
  the roles the sheet needs (`?scene=club&track=one`) is one error listing the scene's roles and clusters.
- **The planner's actions all run**: `accent`, `texture`, `preset` and the `toward` creep as described under
  "Cue sheet" above and in `planner/README.md`.

**Measured** (`SCENE=house TRACK=one BENCH_T=303 ...`, the heavy verse at bar 136-137: 66 cone lights and 174
laser beams lit, haze 0.047/m, no structure, the low camera over the heads; 480 grid, 4 s, the GPU settled
at 2580-2745 MHz; `spike/bench-house-planner.json`):

<!-- planner-table-start -->
| mode | froxel grid | features | fps | CPU frame avg / p95 (ms) | GPU total avg / p95 (ms) | GPU render | GPU compute |
|---|---|---|---|---|---|---|---|
| froxel | 480x270x160 | all | 209 | 4.78 / 5.50 | **4.06** / 5.00 | 1.04 | 3.02 |
<!-- planner-table-end -->

**About 4 ms of GPU per frame at the finest grid**, well under the design's 11 ms budget: the planner lights
two thirds of the heads and 174 of the 280 beams, and the house's everything-lit row (5.5 ms) stays the
ceiling. The row above was taken on an idle GPU with the bench's clock settle (2580-2745 MHz during the
window). Five takes at boost clocks the same day read 3.58, 3.71, 3.71, 3.87 and 4.06 ms avg, so the frame
costs 3.7-4.1 ms and one 4 s row is good to about 10 %. The same frame timed during the card's boost ramp read
4.46-5.29 ms, which is what led to the settle (see the bench paragraph under "Run it"); the everything-lit
house frame re-taken the same way reproduced its signed-off 5.46 ms (5.51 and 5.60 at boost, 7.32 during the
ramp), so the planner's code path has not changed the renderer's cost and the signed-off tables were taken at
boost clocks. The first take (3.58 ms at 34 fps) was made with the owner's game on the same GPU at 96 %
utilisation: the game held the card at full boost, so the pass time was right and only the frame interval was
meaningless. The hand-written house sheet is still the everything-lit bench frame.

**Captures** (1440p, in [spike/](spike/), prefixed `house-planner-`, the planner's own camera):

- `house-planner-bar020-quiet-480.png` (bar 20, 68.5 s, the instrumental after the intro, the cold palette,
  the mid camera): the portal's ten blue spots converging over the heads on the house point, the deck line's
  pink fans rising upstage, the house trusses out of frame above.
- `house-planner-bar110-busy-480.png` (bar 110, 249 s, the double-kick interlude, five roles, the low camera):
  the portal red and opened wide over the house, the deck line white and rising, the towers level across the
  stage, the washes on the deck.
- `house-planner-bar136-climax-480.png` (bar 136, 303 s, the heavy verse, every role, the low camera): the
  frame's orange spots from the portal and both house trusses down and at the stage, and the three laser
  mounts' 174 near-white fans crossing over the crowd from the stage top, the house trusses and FOH. The laser
  dosage is the owner's call, as the house hand-over said: the planner's `look.laser_power` is 12 (the
  hand-written house sheets use 10, the spike 20), and the slider moves it.

## The show language

Section 6 of [docs/SHOW-LANGUAGE.md](../docs/SHOW-LANGUAGE.md), landed 2026-11-08: the controls a hand-written show on
the house needs to say everything section 3 of that document lists. The proof is
[cues/showcase-language-house.json](cues/showcase-language-house.json), Amaranth's bars 34-49 (the same thirty
seconds as the Amaranth showcase) written as four looks, eighteen programmes and six sections with every control
below at least once: `?scene=house&sheet=showcase-language-house&track=amaranth`. The three older house sheets play
unchanged: `src/data/house-sheets.golden.json` is a dump of every pair, the camera, the wall and the haze at eleven
song times from the code before this work (commit 1d26382), and `npm test` holds the sheets to it.

### Actions

Every action keeps its shape `{ bar, beat, fixtures, action, params, duration_beats, easing }`; the new ones and the
new parameters:

| action | parameters | what it does |
|---|---|---|
| `aim` / `laser` with `job: "blinder"` | `fan` | every head of the selection into the active camera's lens (the left member at the camera, the right at its mirror image: pairs stay exact). The pair keeps following the camera until its next aim: a **cut** moves it from the cut, arriving as fast as the class slew allows; a **creep** is tracked over its length, unless the next aim comes before the creep lands (then the pair holds where it looks, and the aim leaves from there: 2026-11-29). The cluster must list `blinder`. |
| `aim` / `laser` | `stagger` (beats), `stagger_order` (`outside-in` default, `inside-out`, `random` with `seed`, and across the stage `left-right`, `right-left`), `stagger_end` (false) | each cluster's pairs arrive one after another instead of together, a step apart in that order, the first on the cue's beat (with `stagger_end: true` the last on the cue's beat and the others before it, so a front can land on a downbeat: the old app's Collide, 2026-11-09): a front running along a truss (the old app's zipper and sunrise; the owner, 2026-11-08: "we haven't unlocked the full range of motion"). A pair is one object, so the mirror stays exact. **`left-right` and `right-left` cross the stage** (2026-11-09, docs/TASTE.md amended the same day: the aim may be lopsided while a travel is in flight): the members arrive one at a time from one side of the stage to the other, the near side's outer first, a centre head in the middle, the far side's inner first, `stagger` beats apart. The pair stays one object with one aim, which arrives with its nearer member; its farther member holds the pose the move left from, then makes the same move late and lands when the front reaches it. When the front has passed the row is mirrored again. A pair is busy until then: a cue that moves it sooner is a warning (its far member would jump). The stagger carries the aim only: a spread, a cone or a roll in the same cue changes on the cue's beat for every pair, as with the other orders |
| `aim` / `laser` | `profile` (`linear` default, `zig`, `weave`, `wave`, `scatter`), `cycles` (1), `phase` (cycles, 0), `seed` (1) | how the `fan` is laid along the cluster's row of pairs (the old app's comb, serpent and frozen scatter; the owner, 2026-11-09: its patterns were the more varied). `linear` weights each pair by its place, the outer most: the plain spread. `zig` leans neighbouring pairs opposite ways by the whole fan (the outer pair inward for a positive fan), a criss-cross; `weave` is its other phase, so stepping zig, weave, zig throws every beam through its neighbour. `wave` lays `cycles` of a sine along each half of the row, a serpent, and `phase` moves it along, so stepping the phase is a travelling wave. `scatter` is a frozen chaos: each pair leans 0.35 to 1 of the fan by its `seed`, the sign alternating so the row never gathers on one point; another seed is another scatter and every pair snaps to it together (resolve it with a focus). A pair is one object, so every profile is mirrored by construction, and a centre head stays on the axis. A cue with a `fan` and no `profile` is linear again. A profile without a `fan` is a warning |
| `aim` / `laser` | `tilt_fan` (deg), `tilt_profile` (`dome` default, `ridge`, `ripple`) | a profile for the tilt: `tilt_fan` degrees added along the row as a dome (the middle of the row most), a ridge (the edges most) or a ripple (`cycles` of a cosine along each half). Even along the row, so the mirror holds. The sign follows the cluster's frame (a standing head and a hanging one tilt opposite ways) |
| `aim` / `laser` with `job: "focus:<name>"` | `twin` (m) | the point split in two: each side of the row gathers on its own point, that far off the axis (two mirrored knots; the old app's twin converge). Pick a point in front of the heads: one behind a hanging head sits on its pan seam, the two sides' pans land a turn apart, and the slew warning says so |
| `aim` / `laser` with `job: "focus:<name>"` | `fan` | every head and fan converging on the named point of the scene's `jobs` block (`"focus:air-centre": { "point": [0, 10, 20] }`); the cluster lists `focus`. The house has `air-front`, `air-centre`, `air-back`. |
| `laser` | `move_beats` | the beats the cue's mechanical move takes (its job, lean, spread, cone and roll leave that long before the cue's beat and arrive on it), apart from `duration_beats`, which stays the fade of its light: a look that snaps in on a downbeat (fade 0) can let its fans travel there over the two beats before instead of jumping (the owner, 2026-11-09: large groups of lasers snapping at once moved too fast). Where the pair's last move landed inside those beats the travel is shortened to leave from there, so it never warns for want of room. A look's laser entry may carry it; a sheet's first section ignores it |
| `laser` | `ring` (deg) | the beams on a cone of that half-angle about the aim axis, azimuths evenly spaced (a cone in the haze, a ring seen from inside); the `spread` is not used while a ring is set; 0 = the flat fan |
| `laser` | `roll` (deg), `roll_rate` (deg per beat) | the formation turned about the aim axis; the rate spins it, counted in beats from the cue, carrying across cues (a new rate never jumps the fan; `roll_rate: 0` stops it where it is). An explicit `roll` is where the formation sits when the cue lands, whatever it spun before: the spin so far is folded into the move, which takes the short way round, so a fan that spun as a windmill or a tunnel lands level when it goes flat (2026-11-08; before, the spin's angle stayed in the fan). The turn follows the frame's handedness, so the two members of a pair turn opposite ways and a rolled fan leans outward on both sides: mirrored, as the taste rules ask (2026-11-08; before, both turned the same way in the room) |
| `laser` | `blade` (deg, 0..60) | a sheet laser (the owner's reference photo, 2026-11-08): each beam of the fan opens into a flat blade of light that many degrees wide in the fan's plane, drawn as two laser lines at its edges (as bright as a fan's own lines from any view) with lit haze between them, brightest against the edges and fading to the middle, brighter seen edge-on and thinner as it widens; its glow in the haze comes from the two edges pushed into the LaserBuffer. The blade opens and closes over the cue's duration. Narrow blades read as separate ribbons, blades as wide as the beam spacing close into one sheet. The edges are placed from the fragment's world position: the texture coordinates of a wedge that narrow at its root interpolate differently in its two triangles, which drew both lines side by side along the seam (the owner's fourth watch) |
| `laser` | `ripple: { amplitude (deg), speed (beats per cycle), phase (cycles along the fan) }` or `null` | a per-beam tilt wave rolling along the fan, the liquid sky; the amplitude fades in over `duration_beats` |
| `laser` | `mask` | an intensity multiplier per beam: `"all"`, `"odd"`, `"even"`, a beam index, or `{ pattern: "chase", rate (hits per beat), order, width (beams lit at once), depth (dip of the rest, 1 = dark), seed }` for a beam walking along the fan (with `follow: "<lane>"` it steps on each hit of that lane instead of `rate` a beat: Losing My Religion's verses step a beam along the deck's fans on every kick, after the owner found the guitar's eighths on the lasers flaring the same beams over and over, 2026-11-08), `{ pattern: "fill", beats, order }` for the fan filling in step by step and staying lit; `{ pattern: "beam" \| "odd" \| "even" \| "all" }` too |
| `laser` | `mask: "outer"` / `"inner"`, or `mask: { pattern: "set", at: [...], beams: [...], steps: [[...], ...], rate, follow, fold (true), depth (1) }` | WHICH beams of the fan are lit, not only how many (the old app's spoke language, the owner's idea there: "when there are 2 on, it could be laser 2 and 15, not just 8 and 9 in the middle"). `at` places beams by where they sit in the fan whatever its beam count, 0 the outer edge and 1 the middle, each lit with its mirror beam (`fold`): `[0]` is the outer pair (`"outer"`), `[1]` the inner pair (`"inner"`; an odd fan's middle beam), `[0, 0.5, 1]` a six-spoke star. `beams` names indices outright. `steps` is a list of such selections taken in turn, `rate` a beat or on each hit of the lane the mask `follow`s: apparent motion with no metal moving, on the drummer's own pattern. A set with nothing to light is a warning |
| `laser` | `mask: { pattern: "keys", lane, lo, hi, release (beats, 1), sustain (false), depth (1) }` | plays a pitched lane's notes (`parts.<lane>.notes`) on a cluster laid out as one keyboard across the stage: its members from the audience's left to its right (left members outer first, the centre, the right members inner first), each member's beams from its left to its right, pitch `lo` on the leftmost beam and `hi` on the rightmost (MIDI; notes outside are not played); each note lights its beam at its velocity on its onset and decays over `release` beats, or with `sustain` is held while the note sounds and decays from its end; the two members of a pair get their own beams (the asymmetry is brightness only, the aim stays one). Someone Like You plays its piano part this way on the deck-edge Vs (the owner, 2026-11-08). `width` (1) is the beams one note lights, centred on its key and running on into the next projector where it must, the neighbours at four fifths: a fuller note where an instrument plays alone (Becoming Insane's solo riff, its voice over the pads, its outro's guitar at 3, the guitar's chugs at 2; the owner, 2026-11-08) |
| `laser` | `colour_rate` (hits per beat) | the `colours` palette runs along the fan, one beam per hit |
| `shape` | `kind: sine \| saw \| triangle`, `channel: pan \| tilt \| zoom \| intensity`, `speed` (beats per cycle), `size` (deg; a 0..1 fraction on intensity), `phase` (degrees of the cycle per member) or `phase_total` (across the cluster), `direction` (1 / -1), `duration_beats` (0 = to the end) | a waveform riding on the channel's track (so it re-centres wherever the base aim goes, and a centre head takes no pan), ramping in and out over the class's acceleration time so the heads start and end at rest. A `saw` ramps over seven eighths and returns over the last eighth (a true flyback would be a teleport). |
| `shape` | `kind: circle`, `speed`, `size`, `size_tilt` | a pan sine and a tilt sine a quarter cycle apart |
| `shape` | `kind: can-can`, `speed`, `size` | a tilt sine with the odd members half a cycle behind the even |
| `shape` | `kind: ballyhoo`, `jobs: [...]`, `rate` (beats per arrival, 1), `fan`, `seed` | a seeded walk among the jobs with an arrival every `rate` beats, each pair its own walk, never the same job twice running, the last interval left free for the aim that follows; the arrivals go through the slew machinery and their shortfalls are summed into one warning per class |
| `pulse` | `follow: "kick" \| "snare"`, `velocity` (true) | the pump decays from each hit of that kit lane (the map's `parts.kick.events` / `parts.snare.events` ride on the grid data) instead of each grid subdivision, and a soft hit lifts the level only part of the way (the owner, 2026-11-08: "following the kick instead of the beat"; in Sk8er Boi's verses the kick is on 1, 1-and, 3, 3-and and a grid pump missed the groove) |
| `accent` | `follow: "kick" \| "snare"`, `release` (beats, 0.5), `velocity` (true) | an accent on every hit of that lane inside the cue's window, the lane's own timing, the gain scaled by the hit's velocity; a programme with `follow` needs no `beat`/`every` |
| `strobe` | `rate` (Hz, 10), `duty` (0.5), `intensity` (x the lit level, 1) or `level` (outright), `duration_beats` (1) | on and off at a time rate from the cue's beat; off phases are dark. A dark fixture (a strobe cell) is lit by `level`. Heads and lasers alike. |
| `chase` | `follow: "<lane>"` | the chase steps on each hit of that lane instead of `rate` a beat (2026-11-15, the beams' steps; `planner/README.md`, "The beams: aims and designs"): the first step shows from the cue's beat and every hit after the first moves it on, as a laser's stepping beam does. With a member order (`left-right`, `right-left`, `sides`) and `width` 1 that is one head of the row lit at a time, walking the stage on the drummer's own hits. An unknown lane warns and the `rate` is taken; `texture` does not follow |
| `chase` | `rate` (hits per beat), `order`, `width` (1), `depth` (1), `seed`, `duration_beats` (0 = to the end) | brightness running across each cluster's pairs: the pairs of one step of the order hold their level, the others dip by `depth`. `texture` is the linear chase of width 1 at depth 0.3 on the same path. |
| `dip` | `to` (0..1), `duration_beats` | the lit level x `to` from the cue's beat for its duration, then as it was: a relative pull-down of whatever the fixtures named are doing (a pulse, a chase, a level a programme gave them), the deepest of two that overlap, a dark fixture dark; it ends by itself, so it cannot leave the rig dim. The breath before an arrival (planner `arrival.ts`, 2026-11-11). A warning without `to` or a duration |
| `colour` | `chase: { colours, rate, order, seed }` | the colours run along the cluster's members (member k in the order wears colour (k + hit) mod n); the colour track shows again after `duration_beats` |
| `colour` | `rainbow: { speed (beats per turn), saturation }` | the hue along the row, one turn across the cluster, advancing a turn every `speed` beats |
| `wall` | `programme`, its parameters, `in` / `out` (fade beats), `beats` (hold; absent = until the next programme; when they run out the wall is dark until the next programme, never the procedural pattern), `light` (0..1) | [the wall as a display and a light](#the-wall-as-a-display-and-a-light). A programme with an `in` fade crossfades from the one it replaced (if that one was still showing), each drawn at its own level (the `intensity` its cue set) while the wall's intensity moves between them, so a dim frame arriving after a bright title arrives dim (the owner, 2026-11-08) |
| `camera` | `track` (-1 to 1), `lift` (0 to 1) | where a preset with a dolly track or a crane travels (`src/rig.ts` cameraPlace): `track` of the way along its track from its own place (half a track to each end), `lift` of the way up (or down) its crane, then `toward` of the way to what it looks at; the look stays the preset's, so a run along the track swings the picture round the rig. A cut lands where it names, the preset's own place where it names neither; a creep that names neither keeps where the shot has travelled. The planner's still pictures travel this way (`planner/README.md`, "A still picture travels") |
| `camera` | `roll` (deg) | the picture tilted about the view axis (the old app's dutch roll): a cut lands at the roll it names (level if it names none), a creep that names one turns to it as it travels. The show library lands a drop a few degrees off level and levels it as the camera pulls back |
| `camera` | `move: "cut"`, `dissolve` (seconds; the sheet's `look.dissolve` is the default, 0 a jump) | the cut crossfades from the outgoing shot over that long: the renderer draws the outgoing shot (the camera just before the cut, the rig as it is now) into a spare target and mixes it into the incoming one after the tone mapping, both live, two renders a frame while it runs (the owner, 2026-11-08: a jump cut in a dark song reads as a bad lighting jump; the incoming shot drew the outgoing one's passes until 2026-11-17, see "Export a show to video"). A cut at the window's start does not dissolve |

**Orders** (`order` on chases, masks and colour chases; [src/patterns.ts](src/patterns.ts)): `linear` (by index: over a
cluster that is outer first, so it runs outside-in by construction), `inside-out`, `outside-in` (over a cluster
the reverse of linear; along a laser fan symmetric about the fan's middle, lighting beam pairs from the centre out
or the edges in), `odd-even` (two steps), `mirrored` (the linear order and back, a ping-pong), `random` (a seeded
shuffle, the same every play). Every chase and mask is counted in hits on the beat grid from its cue, so it is a
pattern, never jitter, and a pair is one object, so a chase in those orders is exactly mirrored. **Three orders run
over the members instead** (the owner's decision on the Sk8er Boi target show, 2026-11-08: asymmetry is allowed as a
sequence; TASTE.md amended): `left-right` lights one member at a time from the audience's left to its right (the
left members outer first, the centre member, the right members inner first), `right-left` the reverse, and `sides`
takes two steps, the whole left side then the whole right (a centre member lights with both). They tell the two
members of a pair apart in brightness alone (`PairState.side`, applied per head by the renderer); the aim stays one
object, exactly mirrored. Along a laser fan, or over the pairs of a colour chase, these orders fall back to the index
order, its reverse and the two halves. **Two more walk the members** (2026-11-12, for a part played on one projector
at a time): `to-and-fro` goes from the audience's left to its right and back, the ends not repeated, so every step is
to a neighbour and the walk never jumps the stage; `fro-and-to` is the same walk begun at the right (along a fan: the
ping-pong from either end).

**A part as a line** (2026-11-12; `planner/README.md`, "A fast part as a line"). Three parameters of a laser's mask:
`line: true` plays the lane's line where the mask plays a lane (a `keys` mask's `lane`, a chase's `follow`): the notes
that start within 40 ms of each other are one, the highest (`lineOf`; made once a show, as the lane `<lane>~line`).
`each: true` on a `keys` mask lays the whole keyboard on each projector's own fan (`lo` its leftmost beam, `hi` its
rightmost, a pitch outside them on the edge beam; the right projector of a pair mirrored, so low is the audience's left
on both), where the row is otherwise one keyboard; with a member chase of width 1 one projector then plays the whole
part. `trail: n` on a chase leaves the n steps behind the lit one glowing, each fading over `release` beats from the
moment it was left (a line moving along the fan; none before the first step). And two for a `keys` mask with `each`
(the figures): `swell: beats` opens the fan from a note's key once it has been held that long, whole at twice that
and for as long as it sounds (held until it stops or the lane's next note starts), closing over the release; `glide:
beats` draws the notes as one beam travelling toward each note's key (about two thirds of the way in that many beats),
`width` beams to each side of it fading out, where a run is too fast to read note by note.

**The motion pass's words** (2026-11-21; `planner/README.md`, "The motion pass: how the notes move"). On a laser's
mask: `contour: true` on a chase that follows a pitched lane makes the beam walk the tune (`contourWalk`): the
first note of the stretch the mask plays over stands where its pitch is in the range the lane plays there (an octave
at the least), every note after it moves the beam toward the audience's right as the tune rises and to its left as
it falls, as many beams as the step is of that range and one at the least, a repeated note one beam on the way the
tune last went; a walk no wider than the fan is slid to lie inside it, a wider one comes back off the fan's edge.
The right projector of a pair is mirrored, as a keys mask's is, the `trail` and its `release` are the chase's, and a
cue that only turns or ripples the fan carries the walk on (the mask is the same one). On a `set` mask stepping
through `steps`: `fade_in` and `fade_out` (beats) bring a selection's new beams up and take the dropped ones out,
from the moment the step was taken; the first selection of a cue stands as it is. On a `keys` mask: `lift` (0..1,
with `sustain`) has a held note come in whole and settle that much under it over half a beat, so each new note of a
held line is a small lift; `reach` (0..1, with `swell`) is how much of the fan a held note opens to each side of its
key. On a `chase` cue: `start` is the step it stands on at its cue, so a chase too slow to step holds one place of
its order (a part's phrase on one projector). And a `shape` may ride on `channel: "ring"`, a laser's ring (a path's
degrees or a wave's, on the ring its cue set, never under a flat fan; held to the class's zoom slew; a head takes no
ring). And a sheet may say `heard: true` (the planner's generated shows do, with the move of that name): its masks
then play each part as it is heard, the planner's `heardNotes` (`planner/src/reading/signal.ts`: without the short,
weak notes the transcriber wrote into another note's sounding). A mask with `line` plays the line of that; a `keys`
mask that plays a lane and not its line plays the lane's own notes less those (`<lane>~heard`, a chord's notes
kept). The lane itself is as the map has it for everything else (the wall, the players, a pulse or an accent that
follows it), and a sheet that does not say so plays every note, as every hand-written sheet does. A sheet may also
say `slide: true`: every mask that plays a line note by note (a contour, a `keys` mask with `each` and no `glide`)
then reaches a note that slides in by its light travelling there (`SLIDE`): a note that starts no more than 60 ms
after the one before it ends, a semitone to a fourth from it, in a bar the sheet's `playing` does not read as chords
or an arpeggio. The note's own shape leaves the note before's beam and eases out onto its own (shared between two
beams where it stands between them), in 0.2 s or six tenths of the time from the note before or to the note after,
whichever is shortest (lengthened from 0.12 s and four tenths on the owner's "too subtle"); the beams it passes glow at 0.4 of its level, fading as it arrives; arrived, it is the jump's
own picture. A mask that glides, or that plays a lane and not its line, is left as it was. And a sheet may say
`picking: true` (2026-11-21, the evening; the owner, of Wonderboy's guitar against a tab: "i think we're still getting
some extra notes in the lane for some melodies"): the guitar's lane is then played as picked, the planner's
`pickedNotes` (in a bar where the guitar picks, a stack is its lowest note, the string picked; a chord reaching more
than an octave under the bar's picked notes, and a bar of chords, are left whole). A mask with `line` plays the line
of that, and a `keys` mask that plays the lane plays it as `guitar~heard` (heard too where the sheet says `heard`);
another lane, and the lane itself for everything else, are as the map has them.

**Stand-ins** (2026-11-21; `planner/README.md`, "Stand-ins"). A follow may carry `rest`, a list of lanes: a laser mask's
(beside its keys `lane` or its chase's `follow`), a pulse's, an accent's or a chase's (beside `follow`). Where the lane
rests `REST.bars` (2) bars and more (`restsOf`: from a note's end, or a hit, to the next; before its first and after
its last), the first of them that plays there at `REST.density` (1) onsets a bar and more drives the light, from
`REST.pad` (half a beat) into the rest to half a beat before the lane comes back (`restLane`, the lane
`<lane>~rest:<a>,<b>`); a stand-in is read as the lane is (its line, as heard), and where the light plays notes by
pitch its notes are put in the lane's own range (5th to 95th percentile). A sheet without `rest` plays as it did.

**The toms' lanes** (2026-11-28; `planner/README.md`, "The toms where they carry the groove"). A sheet's `drums.toms`
(grooves: a bar, a length in bars, whether the kick under it is thin) makes three lanes before its cues are read
(`drumLanes` in `src/cues.ts`): `kick~toms`, the kick's hits and in every groove the toms' (two within 30 ms one, at
the louder velocity); `kick~toms:thin`, the same in the thin grooves alone; `toms~accents`, the toms' big hits in
the grooves (`bigHits` over each groove's own hits: in each of the grid's beats its loudest, as loud as the groove's
middle velocity and more, never two nearer than 0.25 s). The planner names them where the toms carry the groove; a sheet without `drums` makes none and plays as
it did. Tests: `src/drums.test.ts`.

**The slew gate on shapes.** A shape's peak angular speed (a sine of `size` over a cycle of `speed` beats peaks at
2 pi size / cycle; a triangle at 4 size / cycle; a saw's return at 16 size / cycle) is compared with the class
table; a shape the class cannot follow is one warning per class and channel (`a sine of 40 deg over 1 beats peaks
at 524 deg/s on pan, over the spot class's 200 deg/s`) and is never clipped: the warning is the sheet's to act on.

**Selectors** gained `strobes` and `blinders` for the two classes; `all` and `spots` are still the spots alone.

### Looks, programmes and sections

A sheet may define its looks and programmes once and invoke them per section ([src/looks.ts](src/looks.ts); the
Amaranth language sheet is the worked example):

```jsonc
"looks": {
  "drop": {
    "camera": { "preset": "low", "move": "creep", "toward": 0.15, "beats": 8 },   // or just "low" (a cut)
    "haze": { "density": 0.045, "structure": 0.6 },
    "wall": { "programme": "eq", "intensity": 0.3, "hex": "#ff2a10", "light": 0.8 },
    "transition": 2,            // beats the aims take to arrive on the downbeat
    "fade": 0,                  // beats the intensity, colour, haze and wall fades take (default: the transition; 0 snaps)
    "roles": {                  // any selector: a role, a cluster, a group
      "portal": { "job": "floor", "fan": 10, "zoom": 10, "hex": "#ff3010", "intensity": 0.85 },
      "laser-top": { "job": "over-crowd", "spread": 36, "intensity": 0.6, "colours": ["#30ff40", "#ffffff"], "mask": "all", "colour_rate": 1 }
    }
  }
},
"programmes": {
  "tilt-wave": { "action": "shape", "params": { "kind": "sine", "channel": "tilt", "speed": 4, "size": 10, "phase_total": 360 } },
  "snare-2":   { "action": "accent", "params": { "gain": 0.5 }, "beat": 2, "every": 1, "duration_beats": 0.5 },
  "strobe-run": { "action": "strobe", "params": { "rate": 12, "duty": 0.4, "level": 1 }, "duration_beats": 2 }
},
"sections": [
  { "bar": 38, "bars": 4, "look": "drop", "growth": 0, "programmes": { "strobes": ["strobe-run"], "house-a": ["tilt-wave"], "towers": ["snare-2"] } },
  { "bar": 42, "bars": 2, "look": "drop", "growth": 1, "programmes": { "house-a": ["tilt-wave"] } }
]
```

At bind time the rig expands the sections into today's flat cues, deterministically (the same sheet is the same
cue list every play): on the section's downbeat a camera cut (and a creep leaving at the cut, arriving `beats`
later), the haze and the wall, and per selector an `aim` (or a `laser` cue for a laser selector, carrying the
formation and the mask) with the look's `transition` as its duration, a `colour` and an `intensity` with the `fade`;
the first section's aims are presets. Each programme becomes its action at the section's downbeat (or at `beat`, and
again every `every` bars) with `duration_beats` of the programme's own or the section's length. A section lists a programme as
`"name"` (it fires on the section's first bar, and every `every` bars from there) or `"name@n"` (n bars into the
section, and every `every` bars from there), so a phrase-level event sits where the ear puts it: an element entering
on the second phrase is `"lit-40@8"`, a sweep back on the ninth bar `"sweep-stage@8"`; a programme with no duration
and no repeat runs from where it fires to the section's end. Flat `cues` keep working beside them and win at the
same beat (they sort after the expanded cues). A section's **growth** `g` (0 as written, 1 one step bigger,
fractions allowed) scales the look's `fan` and `spread` by `1 + g/4` (and an `aim` programme's `fan` with them, so
a sweep inside a grown look keeps the look's width), its `intensity` by `1 + 0.15 g` capped at 1, and the
programmes' speed **in octaves**, so it stays on the beat grid: a shape's `speed` (beats per cycle), the `rate` of a
chase, a colour chase, a laser mask chase and a `colour_rate`, and a rainbow's `speed` move by the power of two
nearest `1 + g/4` (growth 1 leaves a four-beat wave at four beats and a chase on eighths on eighths; growth 2 halves
the wave and doubles the chase; growth 10 quarters and quadruples), while a strobe's `rate` (Hz) and a laser
`roll_rate` (a spin) scale by the plain `1 + g/4`. Pulse subdivisions, the haze, the wall and the camera do not grow.
An unknown look or programme, a section outside the grid, or a programme fired past the section's end is a
`LookError` listing every problem; an unknown selector in a look is a binding error like any cue's.

**A sheet's own grid** (`grid` in the sheet; `regrid` in [src/cues.ts](src/cues.ts), 2026-11-08). Where the map's beat
grid is wrong for the show, a sheet may carry its own: `{ "bpm": 136.066, "anchors": [{ "bar": 0, "t": 1.5778 }, {
"bar": 34, "t": 61.5487, "beats": 5 }, { "bar": 35, "t": 63.7129 }], "last_bar": 125 }`. The bars run at `bpm` from each
anchor, `beats` to the bar (4), until the next anchor sets its bar's start outright; the bar before it keeps its beats,
spread over whatever length that leaves (a radio edit's five-beat bar is an anchor with `beats: 5` and the next anchor).
The sheet's bar indices are this grid's; the map's lanes (seconds) are kept, and a ring-out past the last bar still plays
to the track's end. The page uses it when a sheet has one; the overlay names it. Sandstorm's map reads the riff-only
intro at 99-550 bpm and the kick-less breakdown in three-beat bars, while the record runs at a steady 136.07 bpm fitted to
the drum stem's kicks (below).

### The wall as a display and a light

[src/wall.ts](src/wall.ts). A `wall` cue may name a `programme`; the programme is drawn every frame at the LED
resolution on a 2D canvas into a texture the LED material samples with nearest filtering (each LED one texel, the
LED grid kept), in the wall's colour at the wall's intensity, with `in` and `out` fades in beats and `beats` to hold
(absent: until the next programme; `programme: null` returns to the procedural pattern). The house wall asks for 16
pixels per metre in its scene file (`pitch`: 448 x 144 LEDs), at which a two-line title is legible from the wide
camera (`spike/language-title-wide.png`); the default scene keeps 4 and its procedural path renders byte for byte
what it did (the select in the material keeps the old arithmetic, and the default captures re-taken are identical).

| programme | parameters | draws |
|---|---|---|
| `title` | `text` (`$title` = the track's title from `analysis/tracks.local.json` through the dev server, else the map's; `\n` or ` - ` splits lines), `size` (fraction of the wall height per line), `align`, `font` (a CSS family list, the display face a look picks: `"Impact, 'Arial Black', sans-serif"`; default the bold sans), `weight`, `style`; `cover` (`first`: the album art for `cover_beats`, 8, then the title; `beside`: the art in the middle, the artist and the song either side), where the track has art | text lines in the face, shrunk to fit |
| `eq` | `bands` (lanes of the map's `envelopes.db`, default those present; `"loudness"` reads the momentary loudness), `floor` / `ceil` (dB, -40 / -8), `mirror` (true), `gap`, `top` (colour at the top) | one column per band rising with its level, mirrored about the middle |
| `waveform` | `seconds` (2), `gain` | the decoded mix around the playhead as a min/max envelope (from `/audio/<slug>.wav` when the work dir is present, else the map's mix envelope as a symmetric amplitude), with the playhead marked |
| `geometric` | `design: bars \| grid \| diamonds \| rings`, `speed` (beats per cycle), `scale` (cells) | scrolling bars, a breathing lattice, nested diamonds or rings growing from the centre |
| `kick` | `subdivision` (1), `cells` (fraction lit per hit, 0.15), `cell` (size, 4), `decay`, `seed` | a seeded field of cells flashing on each hit of the beat grid's subdivision, decaying to the next |
| `mask` | `frame` (cells, 3) | dark with a lit frame, so the beams read against it |
| `drums` | `decay` (0.3 s), `rest` (0.06), `kick_hex` / `snare_hex` / `hats_hex` / `crash_hex` | the kit played on the wall from the map's kit lanes: the kick a disc in the middle swelling on each hit, the snare two bars either side, the hats sixteen cells across the top lit one hit after another, the toms two discs low at the sides, a crash two rings opening from the top corners with the frame flashing; each from its hit at the hit's velocity, the kit standing at `rest` between hits |
| `ripples` | `layers` (`[{ lane, size, level, hex }]`, default the kick's big rings and the snare's small ones), `life` (1.6 s), `seed` | rain on a pond: every hit of a layer's lane drops a ring at a seeded place (the same every play) that opens and fades |
| `ridge` | `lines` (16), `step` (beats, 0.5), `window` (s, 1.2), `gain` (1.6) | the record sleeve's ridgeline: slices of the decoded mix stacked up the wall, the newest at the bottom, a new one every `step` beats as the older ones climb away and fade, each `window` seconds of the mix swelling in the middle and hiding the slices behind it |
| `rain` | `layers` (`[{ lane, level, hex }]`, default the guitar lane), `lo` / `hi` (MIDI), `seconds` (3, the fall) | falling notes: pitch across the wall, time down it; each note falls onto a key line near the bottom and lands as it sounds, a bar as long as the note, flaring as it strikes |
| `chords` | `circle` (`"fifths"`, default the twelve notes in semitones), `glide` (0.2 s), `label` (true), `font`, `style` | the map's harmony (`harmony.chords`) as a triangle joining the chord's root, third and fifth on a clock of the twelve notes (C at the top), the root a bright point, gliding to the next chord and flaring as it changes, its name in the middle; on the circle of fifths a triad's notes bunch together, so the semitone clock is the default |
| `tunnel` | `lane` (a lane or a list, default the kick; the beat without one), `life` (1.8 s), `shape` (`rect` \| `ellipse`) | frames rushing out of a vanishing point in perspective, one born on each hit, along faint rails from the corners |
| `stars` | `count` (220), `seed`, `drift` (beats per wall width, 96; 0 holds), `lane` (the hats), `per` (3), `pulse` (a lane lifting the field, e.g. the kick), `base` (0.55) | a night sky: a seeded field of stars drifting sideways, each hit of `lane` flaring a few stars of its own, a hit of `pulse` lifting the whole field |
| `aurora` | `ribbons` (3), `speed` (beats a cycle, 16), `follow` (`loudness` or a lane's envelope), `floor` / `ceil` (dB), `hex2` (the upper colour) | curtains of light hanging from drifting edges, brightest at the edge and fading up, their height rising and falling with `follow` |
| `scope` | `seconds` (0.8), `gain` (1.4), `stretch` (2.2), `spin` (beats a turn, 32) | a circular oscilloscope: the last moment of the mix drawn round a ring that breathes with the loudness and turns slowly |
| `roll` | `layers` (`[{ lane, style: "line" \| "dots", level, hex }]`, default the piano as dots under the voice as a line), `seconds` (8 visible), `at` (the playhead, 0.6 of the width), `lo` / `hi` (MIDI, 45 / 80), `thickness` (3 LEDs), `glow` (5), `ahead` (0.18) | the song as a piano roll scrolling past a playhead: time across the wall, pitch up it, the map's note lanes drawn as a melody line or as dashes, like a pen: the part of a note already played bright (fading as it scrolls away), the part to come faint (`ahead`), a brighter point where a line's voice is now, so the line steps to a new pitch as the note strikes (the Someone Like You choruses, after the owner found the rings bland). A `line` draws one melody, the highest note sounding at each moment, and joins a note to the next only under a quarter second apart and within an octave (2026-11-08: Becoming Insane's vocal lane doubles the voice at the octave, and the line used to zigzag between the two) |
| `kaleido` | `seed` / `variant`, `phrase` (bars, 8), `steps` (a bar, 1), `lead` (the riff's lane, `other`), `hex2` | a seeded mandala in the middle of the wall and its mirrored echoes either side: four rings inside out (petals, stars, dashed rings, dots, rays, a lattice; the seed picks the folds, 5 to 12, and each ring), the heart swelling on the kick, the riff lighting the second ring's elements by pitch class with their mirror images, the snare the third, each hat ticking one element round the rim from the top both ways; the rings step half an element round `steps` times a bar, alternate rings opposite ways, at rest on the beat; every phrase one ring is redrawn and crossfades in over a beat |
| `weave` | `seed` / `variant`, `style` (`arcs`, `ribbons`, `diagonal`, `triangle`; default from the song's seed), `cell` (LEDs, 18), `rings` (4), `phrase` (8), `lane` (the kick), `lead`, `hex2` | a carpet of tiles mirrored about the centre line and the middle row; each hit of `lane` turns over one ring of tiles from the middle out (a ring a beat, the carpet re-woven every bar of four on the floor), the turned ring flashing; where the lane is silent the carpet holds; a new carpet arrives every phrase the same way; the riff lights four mirrored tiles per note. A song keeps one style whatever its variants (`weaveStyleFor`) |
| `spiro` | `seed` / `variant`, `bars` (a figure, 2), `turns` (3), `damp` (0.3), `phrase` (8), `layout` (`pair` or `single`), `hex2` | a damped harmonograph: a pen drawing a Lissajous figure of a seeded frequency pair once every `bars` bars, the figure left behind shrinking and fading turn by turn, turned a step on every downbeat, so the trail is a rosette of nested figures; a new pair every phrase, morphing over two beats; a mirrored pair by default (the right the left's reflection) or one across the wall; the kick widens the line and flares the pen, the snare lights the newest figure |
| `warp` | `seed` / `variant`, `lane` (a name or a list, the kick and the snare), `life` (0.7 s), `stream` (beats, 2), `hex2` | hyperspace: every hit throws a burst of streaks from the middle out past the edges (the seed's count, 8 to 24, each burst its own mirror image, set half a step round by a seeded alternation, every fourth in `hex2`), a field of stars streaming outward with the beat; a snare roll throws sixteen bursts a bar, then thirty-two; the loudness's rise lengthens and brightens them |
| `mosaic` | `seed` / `variant`, `lane` (the kick and the snare), `cell` (LEDs, 12), `decay` (0.16 s), `hex2` | the wall as a board of cells flashing one symmetric figure a hit: four hits sweep one figure (rings out from the middle, diamonds in, columns either side of the centre line, rows, a cross, a widening checker, a mirrored cluster) in a seeded order, the first of each group in `hex2`; a hit a beat sweeps a figure a bar, a snare roll four, then eight |
| `contour` | `seed` / `variant`, `levels` (9), `cell` (LEDs, 4), `phrase` (8), `hex2` | a topographic map of the song's own terrain (four hills and hollows from the seed, mirrored): the lines flow out from the hilltops a quarter of a line a beat, each step landing on its beat; the bass swells the hills, each kick lights the next line out, every third line is an index line in `hex2`; every phrase one hill moves |
| `halftone` | `seed` / `variant`, `cell` (LEDs, 8), `phrase`, `hex2` | the wall as a field of dots, each dot's size the meeting of waves rippling out of two seeded sources (mirrored), stepping out a quarter wavelength a beat; each kick sends a ring of swollen dots out from the middle; the largest dots in `hex2`; new sources every phrase (rested from the library by the owner, 2026-11-11) |
| `twist` | `seed` / `variant`, `steps` (a bar, 1), `phrase`, `hex2` | three op-art whorls of nested polygons (the seed's polygon, 14 to 21 deep), each turned a little from the one round it, the turn swinging to a new angle on every downbeat, the right whorl the left's mirror image; the kick's ring runs inward through the nest, the snare flashes every other polygon |
| `rose` | `seed` / `variant`, `per` (steps a hit, 4), `phrase`, `hex2` | a Maurer rose: the web of lines joining the rose's points a seeded prime number of degrees apart, drawn from both ends at once (so it is symmetric as it grows) by the clock and by the hits of the kick, the snare and the hats, the newest strokes in `hex2`; once whole, the petals glow through it; a new rose every phrase |
| `circuit` | `seed` / `variant`, `travel` (beats, 1), `phrase`, `hex2` | circuit traces running out from the centre line to pads (a seeded walk that never crosses itself, mirrored); each kick sends a pulse out along a few of them, the snare lights a few pads, the hats flicker the vias; every phrase a new board grows out from the middle (the library: electronic songs only) |
| `shapes` | `scale` (1), `hex2` | each drum hit a shape at a seeded place in its lane's zone, popping in and shrinking away: the kick a disc low in the middle, the snare triangles, the hats diamonds across the top, the toms hexagons low at the sides, a crash a star in the top corners; the pairs mirrored |
| `ribbon` | `lane` (the vocals), `lo` / `hi` (MIDI), `seconds` (5), `hex2` | the voice as a ribbon of five strands flowing out from the middle to both sides (the voice now at the centre, what it sang `seconds` ago at the edges), its height the pitch, its width the voice's loudness; the strands cross where each new note begins and the head at the centre flares on it; it breaks where the voice breathes |
| `tide` | `lane` (the bass), `hex2` | the bass as the sea: the water's level the bass's loudness, waves travelling out from the middle, swelling on each bass note and longer as the bass goes lower; a darker swell behind, the crest in `hex2`, foam on the notes |
| `constellation` | `lane` (the lead), `lo` / `hi`, `trail` (s, 3.5), `seed`, `hex2` | the lead's notes as stars: every pitch a faint star of its own (seeded, mirrored), a note lighting its star and drawing a line from the note before, the lines fading over `trail`, so a riff draws its own figure every time it comes round |
| `booms` | `lane` (the sub; the kick without one), `min` (velocity, 0.5), `life` (1.6 s), `hex2` | the sub's strong booms (no stronger one in the 0.3 s before) as domes rising out of the floor in the middle, at most half the wall wide and two thirds high, sized by the boom, the edge in `hex2`; a horizon near the bottom glowing with the sub and shaking on a big boom (the library: songs whose sub booms) |
| `heartbeat` | `lane` (the kick), `seconds` (3), `hex2` | the kick as a heart monitor: a trace with the moment at the middle and the last `seconds` running out to both edges, a spike on each kick at its velocity and a smaller one on each snare, a monitor's faint grid behind |
| `harp` | `lane` (the lead), `lo` / `hi`, `decay` (0.9 s), `hex2` | the lead's notes plucking strings across the wall, a string a semitone, low on the left; each note sets its string swinging, dying away and held while the note sounds |
| `letters` | `text` (`$song`), `every` (beats, 1) or `lane`, `sweep` (beats, 8), the face | the song's name arriving a letter at a time, each dropping in to land on its beat and flaring in `hex2`; once whole, a light sweeps across it |
| `marquee` | `text` (`$artist * $song *`), `speed` (LEDs a beat, a wall's width every two bars), `size`, the face | the names scrolling right to left, entering from the right, each character struck twice (the second a step behind in `hex2`, Prism's chromatic double strike), brightening on the kick, a rule above and below |
| `byline` | `text` (`$title`), `track` (0.2 of the size), `spread` (beats, 32), the face | the artist's name large, its letters spreading apart, the song under it in `hex2` behind a rule opening from the middle |
| `echo` | `text` (`$song`), `life` (0.9 s), `lane`, the face | the song's name in the middle, an outline of it opening outward on each kick (the beat where there is none) |
| `cover` | `style` (`duotone`: the cue's colour and `hex2`; or `straight`), `sides` (`blur`, `mirror`, `continue`, `dark`), `push` (1: none; 1.3 a slow push-in) over `beats` or `push_beats` | the album art centred at full height, its sides the cover's colours blurred outward, mirrored copies, or the programme it replaced going on round it; in two tones the shadows stay black (a light cover is drawn from its negative), so it never fights the lights |
| `cover-kaleido` | `seed` / `variant`, `folds` (6-12 from the seed), `steps`, `zoom`, `phrase`, `hex2` | a kaleidoscope sampled from the cover in two tones: the mirrors fixed on the wall, the picture turning behind them half a wedge every downbeat, the kick zooming in a little, the window moving to another part of the cover every phrase; symmetric about the centre line |
| `cover-tiles` | `seed` / `variant`, `tiles` (3 or 4), `lane` (the kick), `hex2` | three covers across the wall (the outer two mirror images) cut into tiles in two tones; each hit (at most one a beat) sends a wave of turning tiles from the middle across the whole board, finished within the beat, a turned tile showing the colours swapped |

**The generative set** (`kaleido`, `weave`, `spiro`; the owner, 2026-11-08: "a couple of like... interesting geometric
patterns that are generated to the music based on a seed to have some that are always going to be new, assuming that we
can get them to look cool and not just like random chaos"), and **the frantic pair** (`warp`, `mosaic`; after watching the
first three: "a few LED board designs that are... faster and more frantic? when there's a fast beat and crescendo"). Each
is drawn from a seed: the same seed and song draw the same picture, a new seed a new design (the owner: "the same seed
should result in the same scene, but different seeds could result in different ones"). The seed is the track's own hash
unless a cue gives one (`WallSources.seed`, `trackSeed` of the map's `track.source_sha256`), mixed with the programme's
name; a cue's `variant` steps it, `seed` sets it outright. Each is composed rather than noise: mirror symmetry about the
wall's centre line (the rig's own axis), two colours (the cue's and `hex2`, default the cue's whitened), moves that land
on the beat or the downbeat, and a design that develops on the phrase (`phrase` bars, counted from the programme's first
bar: the wall clock carries the bar and its fraction, a programme the bar it started in, `bar0`), one element at a time.
They are driven by the music (the kick, the snare, the hats and a pitched lane light and move them, the loudness sizes
them); where the kit stops their motion stops, and a snare roll speeds the frantic pair by itself. All five on Sandstorm,
each with the song's seed and variants, the frantic pair on the builds and the rolls:
`?scene=house&sheet=showcase-wall-generative-house&track=sandstorm` ([cues/showcase-wall-generative-house.json](cues/showcase-wall-generative-house.json)).
The pure parts are tested (the seeds, the phrase clock, the mandala's designs and their one-ring-a-phrase development, the
carpet's symmetry under its flips, the harmonograph's coprime pairs, the bursts' and the figures' symmetry, one weave style
per song). `__rig.wallShot(name)` writes the wall's last frame at the LED resolution to `spike/<name>.png`, for judging a
programme up close.

**The third set and the album art** (`contour` to `cover-tiles` above, [src/wall-generative.ts](src/wall-generative.ts),
[src/wall-music.ts](src/wall-music.ts), [src/wall-text.ts](src/wall-text.ts), [src/wall-cover.ts](src/wall-cover.ts); the
owner, 2026-11-10: "i think that we need to have a lot more LED patterns", and the album art's four decisions the same
day, docs/SHOW-LANGUAGE.md decision 16). Three kinds: seeded geometry made like the generative five (seeded by the
track, mirrored about the centre line, landing on the beat, developing a phrase at a time, driven by the kit, the bass
and the loudness), the music's parts drawn (the kit, the voice, the bass, the lead, the sub, each its own picture), and
the title's moments (only the track's names, never a sung word). The art comes from local files only
([src/cover-source.ts](src/cover-source.ts), `npx tsx scripts/covers.ts`: the picture embedded in the audio first, else
`Folder.jpg`, `cover.jpg`, `AlbumArt_*_Large.jpg` beside it, written as `<work_dir>/<slug>/cover.png`), the dev server
serves it as `/cover/<slug>.png` the way it serves the mix (404 where a track has none), and the page hands it to the
wall (`WallSources.cover`: the centre square at the wall's height, its luma stretched). It is straight on the title
card and at the end, two-tone everywhere else (the cue's colour for the middle tones, `hex2` for the highlights, the
shadows black; a light cover, One's, is drawn from its negative so the wall stays mostly dark), or the source of a
pattern. The art never enters git, and neither does a capture that shows it (the tests use synthetic pictures; the
bench's captures of the art tracks are deleted). Each programme draws on the CPU in 0.3 to 2.2 ms a frame (the wall
preview's `__wall.cost` over each tour stop: the echo's scaled outlines and the contour's marching squares the
dearest, the push-in over the contour 2.1 ms). All of them in turn: the wall tour,
`?scene=house&sheet=library-walls-house&track=one` (planner/README.md, "The wall tour").

**Measured** (2026-11-11, `RIG_URL=... node scripts/bench-generated.mjs`, every analysed track's generated show at its
busiest passage, the art tracks with their art, the finest grid with everything on, one settled row each; the GPU at
2625-2745 MHz): the GPU's worst p95 is **10.51 ms** (Children's 99-106, its average 6.38) against the 11 ms budget, and
every average is 5.6 to 7.2 ms (Amaranth 7.21 with the cover pushing in over its breakdown, Once Upon a Time 7.23 the
same, Losing My Religion 7.23). The wall's programmes cost the GPU nothing new (the same 448 x 144 texture a frame);
their price is the CPU's. Seven of the twelve rows ran at 56 to 78 fps with a 13-18 ms CPU frame; main's code at the
same bars was as slow (In Da Club 0-5: 18.1 ms on main, 15.4 here; Losing My Religion 121-128: 16.7 and 17.4; One 15-22:
15.8 and 14.1), so those passages' CPU frame is not the wall's (all three wear the voice's glide or the lasers' hand-over).

**The owner's first watch of the wall tour (2026-11-11)**, programme by programme: the rose "decent, nothing too great";
the constellation "great for a melody, really cool"; the harp "quite cool, looks good"; the contour "interesting, good
enough to make the cut"; the marquee and the byline "good"; the ribbon "it wasn't super clear what drove this one"; the
tide "decent, nothing special"; the letters "fine"; the heartbeat "pretty cool, good matching to the drums"; the shapes
"pretty good, a little cartoony, but well matched to the sound"; the halftone "not that great"; the circuit "not bad,
but won't fit some songs"; the twist "pretty cool"; the booms "not bad, but very big and didn't match the music that
great"; the echo "not bad"; the cover pushing in with blurred sides "looks pretty awesome", over the contour "pretty
cool", with mirrored sides "not bad"; the cover kaleidoscope "okay"; the cover tiles "pretty cool, but need to make
sure that it finishes the tile flips". And overall: "these are looking pretty good, we can include most of them unless
i indicated that they were actually not good". The rules from it:
- *the halftone is rested*: out of every pool and the tour, kept in the rig (`rested` in walls.ts);
- *the circuit only where the song reads electronic* (Becoming Insane, Children, Sandstorm by the tagger's electronic
  tags standing out by 0.15: `vibe` in walls.ts);
- *the booms smaller and on the music*: only the strong booms (velocity 0.5 and up, no stronger one in the 0.3 s
  before), at most half the wall wide and two thirds high, sized by the boom; and only for songs whose sub booms (the
  electronic tags; hip-hop's too once the tagger has it);
- *the ribbon reads as the voice*: its strands cross where a new note begins and its head flares on each sung note
  (they turned on a clock before), its width the voice's loudness more strongly, its pitch less smoothed;
- *the cover's tiles finish their flips*: each kick (at most one a beat) sends a wave of turning tiles from the middle
  across the whole board that ends within the beat, so the board is one face between the kicks (it used to turn one
  ring a kick and stop mid-sweep);
- the rest are in the generated shows as they were. The owner's verdict after these changes, the same day: "Send back
  to main". Over seven seeds of the twelve tracks the walls now go: the roll
  116, the ribbon 88, the constellation 62, the contour 53, the harp 49, the twist and the rose 48 ... the cover's
  kaleidoscope 17, its push-ins 21, its tiles 7, the title's moments 9.

**The wall preview** ([wall.html](wall.html), [src/wall-preview.ts](src/wall-preview.ts)): the LED wall alone on a 2D
canvas, the sheet's wall cues played with the same renderer and sources as the rig (the map's lanes, notes and
envelopes, the decoded mix, the art), at three canvas pixels an LED; no WebGPU and no 3D, so it works while the GPU is
busy. `wall.html?sheet=<a sheet in cues/>`, or `?gen=1&track=<slug>[&seed=n]` for a generated show; `&bar=n`; space
plays; the audio box plays the mix. For a script: `__wall.at(bar, beat)`, `__wall.cost(fromBar, toBar)`.

**The palette swatches** ([palettes.html](palettes.html), [src/palette-swatches.ts](src/palette-swatches.ts)): the palettes
the generated shows draw for a run of seeds of one track (the planner's `drawPalette`, planner/README.md "Borrowed motion
and structure, never a whole look"), as swatches: per seed the scheme, the style and the key hue, the five inks (F full
colour, T pale tint, W white with a cast; a quiet class's three unworn inks faded), the night, and the pairs eight of the
library's looks wear; above them, the key's odds by hue as the song's tags tilt them. For judging the spread at a glance
before watching shows (the owner, 2026-11-11, on the seven families: "these color palettes all look pretty similar").
`palettes.html?track=<slug>[&from=1][&n=48]`; the first card is the track's own seed; "watch" opens that seed's show. The
dev server writes them with the current planner (`/api/palettes`), so an edit shows on reload; a track of the player's
library is read from the library's own map (2026-11-18). No WebGPU.

**The second set** (`drums` to `scope` above; the owner, 2026-11-08, after the first watch of the Losing My Religion target
show: "we need to come up with a lot more options for the LED screen so its not repetitive and always the same ideas in
each song"). Each reads something the map already carries: the kit's hits (`drums`, `ripples`, `tunnel`, `stars`; the
page hands every lane's hits to the wall as `WallSources.lanes`), the pitched lanes' notes (`rain`), the harmony
(`chords`; `WallSources.chords` from the map's `harmony.chords`), the decoded mix (`ridge`, `scope`), the loudness or a
lane's envelope (`aurora`). The clock carries the beat's length (`beatSeconds`) for the ridge's spacing. All nine in
turn, each for seven bars after a name card, on a dark stage: `?scene=house&sheet=showcase-wall-house&track=losing-my-religion`
([cues/showcase-wall-house.json](cues/showcase-wall-house.json)). The pure parts (hits in a window and their decay, the
chord labels as triads, the two circles, the seeded star field) are tested; the drawing runs in the browser.

**Title faces by vibe.** The owner judged the bold sans plain for a music show (2026-11-08) and asked for a face per
song's vibe; the candidates were rendered at the wall's LED resolution (448 x 144, the two-line card) and compared
side by side in `spike/target-sk8er-boi-title-fonts.png`, `spike/target-fonts-ballad.png`,
`spike/target-fonts-frantic.png` and `spike/target-fonts-library.png`. The faces are Windows system fonts (the wall
draws on a 2D canvas, so any installed family works; each entry below carries a fallback). Thin scripts (Edwardian
Script, Vivaldi) break up at this resolution; heavy, condensed or calligraphic faces with some weight read. The
picks so far, as the sheet's `font` string, with the song-level tags that would let the planner choose them:

| vibe (energy class) | tags | face | alternative | chosen for |
|---|---|---|---|---|
| pop-punk, skate (fast) | alternative rock + pop, angry, fast | `'Kristen ITC', 'Segoe Print', sans-serif` bold (a marker scrawl) | `Bauhaus 93` | Sk8er Boi (the owner's pick) |
| ballad (still, slow) | ballad, calm, melancholic, acoustic | `Gabriola, 'Palatino Linotype', serif` (a calligraphic serif) | `'Palatino Linotype'` italic | Someone Like You (proposed) |
| psytrance, frantic electronic (frantic) | psytrance / EDM, very fast, electronic synthesizers | `'Agency FB', 'Bahnschrift SemiBold Condensed', sans-serif` bold (tall condensed) | `Unispace` bold (a monospace); `Magneto` bold for a chrome script | Becoming Insane (proposed) |
| metal (mid, heavy) | heavy metal / thrash, aggressive, distorted guitars | `Stencil, 'Bernard MT Condensed', serif` | `'Bernard MT Condensed'` | One (proposed) |
| symphonic, orchestral (mid) | orchestral strings, heavy metal + ballad | `'Perpetua Titling MT', Centaur, serif` (Roman capitals) | `Castellar` | Amaranth (proposed); Vagrant Story takes `Centaur` |
| hip-hop (mid) | hip-hop / rap, dense | `'Franklin Gothic Heavy', Impact, sans-serif` | `Impact` | In Da Club (proposed) |
| disco, funk (mid) | funk / disco, euphoric | `'Cooper Black', Broadway, serif` | `Broadway` | Get Lucky (proposed) |
| 90s alternative (mid) | alternative rock, folk rock, melancholic | `Georgia, 'Century Schoolbook', serif` italic | `Rockwell` | Losing My Religion (proposed) |
| downtempo electronic (slow) | electronic, dreamy, atmospheric | `'Century Gothic', 'Tw Cen MT', sans-serif` (geometric, light) | `'Tw Cen MT'` | Once Upon A Time (proposed) |

The planner's rule when it writes the wall (docs/SHOW-LANGUAGE.md section 7, item 6) is this table read from the
map's `character.song_tags`: genre first, then mood and energy; a hand-written sheet names the face outright. Since
2026-11-09 (step 3, the owner: "fix the table where it reads a song wrongly") the planner reads how far a song stands
out on each tag over the score most songs get (the tagger scores every song a little pop, ballad and alternative rock),
and every one of the twelve analysed songs reads its row above: Amaranth the Roman capitals (orchestral strings over
heavy metal; the plain sum had given it the stencil), the Vagrant Story opening Centaur, Children and Once Upon a Time
the geometric sans, Sandstorm Eras Bold. Since 2026-11-10 the tagger has a hip-hop and a disco tag (the analysis
character stage, version 2), and In Da Club and Get Lucky read their rows by their own genre (In Da Club stands 0.48
over the typical on hip-hop, Get Lucky 0.37 on funk and disco; no other song more than 0.11); before, they were read
from the nearest tags it had (planner/src/library/palette.ts `FACES`).

**The wall as a light.** `light` (0..1) puts the wall's mean colour and brightness (the drawn frame's mean, or the
procedural pattern's, times the intensity) into the froxel pass as three 110-degree cones spread across the wall
plane 0.3 m in front of it, facing the house ([src/lights.ts](src/lights.ts), `WALL_LIGHT`), so a red wall reddens
the haze and the deck in front of it; the three slots sit after the heads in the light buffer and are in the loop
only while the light is above zero, so a sheet that never asks for it costs nothing. The power is capped
(`WALL_LIGHT.power`, 60 in the spots' units for the whole wall at light 1 and a white wall at intensity 1) so the wall
never dominates; the sheet's `intensity` (0.3 is a lot) and `light` are the knobs.

### Measured

The language sheet's button bar (bar 49: every cone light lit including the 14 strobe cells and the 8 blinders
held steady, all 280 laser beams, the wall's light at full, haze 0.045/m, structure 0.6, the low camera; `SCENE=house
TRACK=amaranth SHEET=showcase-language-house BENCH_T=92.3 BENCH_BARS=49-49 ...`, 4 s rows, the GPU settled at 2745
MHz; `spike/bench-house-language.json`):

<!-- language-table-start -->
| mode | froxel grid | features | fps | CPU frame avg / p95 (ms) | GPU total avg / p95 (ms) | GPU render | GPU compute |
|---|---|---|---|---|---|---|---|
| froxel | 480x270x160 | all | 114 | 8.75 / 9.90 | **7.05** / 7.18 | 1.15 | 5.91 |
| froxel | 480x270x160 | no-wall-light | 121 | 8.26 / 9.50 | 6.54 / 6.75 | 1.08 | 5.46 |
<!-- language-table-end -->

**7.05 ms of GPU at the finest grid with everything lit**, against the design's 11 ms budget: 1.6 ms over the
house's earlier everything-lit row (5.46 ms for 96 cones and 280 beams), of which the wall's light is 0.5 ms (three
wide cones reach most tiles) and the 22 strobe and blinder cones the rest (the blinders are 70-degree cones, a
quarter of the screen each like a wash). The per-beam laser controls, the shapes and the chases are CPU-side
arithmetic on the per-pair tracks: the frame interval grew from 6.8 to 8.8 ms (143 heads and 280 beams written per
frame, plus the wall's 448 x 144 canvas drawn and read back), still well inside 16.7. The wall's texture upload is
258 KB a frame.

**Captures** (1440p, in [spike/](spike/), prefixed `language-`, the sheet's own camera unless said):

- `language-build-title-rings` (bar 35, the mid camera): the title card legible on the wall, 16-beam rings from the
  five portal-top projectors, the blue frame pumping, the tilt wave on the first house truss and circles on the
  second, the towers' can-can. `language-title-wide` is the same frame from the wide camera.
- `language-riser-fill` (bar 37): the house fans filling in beam by beam from the middle, the rings widened and
  spinning on every other beam, mid and high shimmering on sixteenths.
- `language-drop-strobe` (bar 38 beat 1): the strobe bar and the house cells on the drop's first flash, the EQ on
  the wall, the warm scheme snapped in.
- `language-drop-chases` (bar 39): single-beam chases walking along the house fans, the spinning floor Vs, the
  liquid sky rippling across the room with its colours running, the colour chase on the back truss, colours
  running along the portal-top fans, the ballyhoo on the upstage trusses.
- `language-chorus-blinders` (bar 42, growth 1): the blinders on the chorus downbeat flooding the house warm, the
  spreads a quarter wider and the chases a quarter faster.
- `language-air-focus` (bar 44, the crowd camera): every mount converging on the focus point in the air over the
  heads, rings on the wall, the rainbow on the towers.
- `language-breakdown-waveform` (bar 46, the aerial camera, re-taken 2026-11-09 from its new place): ice white at a third, the waveform on the wall, the
  floor Vs masked odd and even.
- `language-kick-wall` (bar 47): the kick field flashing on the wall after the mask framed the beams.
- `language-button` (bar 49): everything lit, the bench frame.

**The default scene is untouched.** `bar130-froxel-480`, `bar134-froxel-480` and `bar134-crowd-480` re-taken through
`SHOTS_ONLY=1` after the LED material, the light buffer and the class tables changed are byte-identical to the
committed PNGs (`git status` clean; `node scripts/pixdiff.mjs` max difference 0).

## The target shows

Step 3 of [docs/SHOW-LANGUAGE.md](../docs/SHOW-LANGUAGE.md) section 8: one hand-written show per benchmark track,
whole song, written as looks per section and programmes per phrase, from the map and the ear alone (the Beat Saber
reference lanes are a verifier, compared with afterwards, never read while writing). If a show written this way
looks polished by the five tests of section 1, the planner's job is to reproduce that craft from the map, and the
sheet is its golden reference for the track's energy class.

### Sk8er Boi (the fast class)

[cues/target-sk8er-boi-house.json](cues/target-sk8er-boi-house.json), written 2026-11-08 and reworked over six
watches the same day; **the owner's verdict: good enough for now to be the fast class's golden reference, with room
for improvement left** (the verses most of all): `?scene=house&sheet=target-sk8er-boi-house&track=sk8er-boi`. Avril Lavigne, 150 bpm, F major, 3:24, the
125 bars of `maps/sk8er-boi.json` (bar 0 a two-beat pickup). The sheet carries its own song map (`song_map`), shot
list (`shot_list`) and dosage ledger (`ledger`) beside the looks, so a reader can follow it top to bottom; the short
form:

- **The song, as mapped by ear and from the kit lanes and moments** (the map's identity letters lump the verses
  and the choruses together as B, so the labels and the ear decided the structure): intro 0-8 (kick and hats enter
  at 1, fill at 8); verse 1 9-24 (vocals enter at 9, two 8-bar phrases); chorus 1 25-32; a two-bar drum break 33-34
  (guitar and bass out); verse 2 35-50 and a one-bar stop at 51 (kick out); the doubled chorus 2 52-67 (fill at 59
  between its halves); a break 68-69 (guitar out, the pickup fill at 69); the guitar break 70-77 with the drums out
  for bar 73 and a fill at 77; the "sorry girl" bridge 78-93, which wears the verse frame; the quiet pre-chorus
  94-100 (bass and kick halve, the kick doubles back at 97); the hole bar 101 (the voice alone) and the fill bar 102;
  chorus 3 103-118, the loudest and densest section and so the drop; the outro's final chord at 119 and the
  ring-out to 124.
- **Looks, one per section type**, each a colour, a position set per cluster, a laser formation per mount, a wall
  programme and a camera: `intro` (ice white, the frame alone pumping on the kick from bar 1, the title card),
  `verse` (its third design, 2026-11-08, after the owner asked for a different flavour rather than the lattice
  again: a backlit silhouette. Everything in front of the band is dark; the upstage trusses throw white through the
  portal opening toward the house and the deck line throws it low over the heads, all stomping with the kick lane;
  the portal legs flash white across the room on every snare; the frame's ghost stands as thin shafts straight up;
  the voice has a warm wash; no laser is on steadily, only red staccato bursts where a lane breaks its pattern. The
  backlight builds over the phrases (the high truss joins on the second, the hats run across on the third, the
  beams lift to the sky for the turnaround) and the chorus drops everything forward. Colour arrives with the
  verses' growth: white, then warm, then red for the bridge),
  `chorus` (hot pink and white, violet in the sky: the frame swings over the crowd, the house answers white at the
  stage, pink Vs behind the band, three laser mounts and the EQ on the wall; it snaps in), `break` (the band stops:
  the seven elements every section carries hold their aim and go white at the floor, the rest and the lasers go
  out, the kick field on the wall), `hold` (the drums-out bar: a quarter, everything stopped), `inst` (acid green
  and white from the aerial camera, spinning cones over the crowd, the side-wall canopy, rings on the wall), `pre`
  (deep blue and violet, subtracted to five elements, no chases, the waveform on the wall), `riser` (dark, the
  heads already in the drop's positions, a pink frame on the wall) and `outro` (white at full on the chord, the
  rise, the warming to amber, the title again).
- **Recurrence with growth.** The three choruses are one look at growth 0, 1 and 2: a quarter then half wider and
  brighter, the shapes twice as fast at the last, and the later choruses bring in what the first held back (the
  high fans, the spinning floor Vs, the side-wall canopy with its liquid sky, the FOH pair); the verses are one
  look at growth 0, 0.75 and 1.5 with the back truss, the portal-top fans, the canopy and the legs' run joining in
  turn. Inside a section, the second phrase introduces one element (`name@8`).
- **Programmes from the vocabulary at the fast class's speeds, developing every phrase.** The owner's first
  watch (2026-11-08) found the sections coherent but repetitive and the laser fans "wiggling", so the sheet was
  rewritten with the phrase as the unit of change inside the section's frame (the second pass; the looks, colours
  and ledger did not move). The kick pumps the frame (deep in the chorus) and the lasers (in brightness only: the
  fan pulse on a laser swings the whole fan's aim on the beat, which the taste rules forbid and the eye reads as a
  wiggle, so lasers never take it), the hats' eighths run the deck line as a chase that changes order every two
  phrases, tilt waves run the house trusses (a cycle per bar in the chorus, two in the verse) and give way to
  circles and can-cans phrase by phrase, the deck line's pairs cross and uncross on every chorus beat, the legs nod
  or run, the mid truss walks a seeded ballyhoo for six bars and rests for the gesture that follows. Positions
  change on phrase boundaries: in the verses a house truss sweeps from over the crowd to the band over two bars on
  the third phrase and the other follows on the fourth; in the choruses the first truss swings to the crowd on the
  fifth bar and back on the ninth. The hook's call and response is a colour trade: the frame, the deck line and
  FOH swap pink for white with the house trusses and the mid truss every two bars, on the downbeat. The lasers
  change formation every phrase (flat fans with the colours running, then spinning cones, then flat again, then the
  liquid sky; a beam walk that turns from linear to outside-in at the half; a fan that goes dark and fills in beam
  by beam; one beam hopping about the high fans) and the mounts enter one per bar as a chorus starts. Aim never
  moves on the beat; the beat pumps brightness and the heads' fans.
- **The pulse layer follows the drummer** (the owner's ask after the fourth watch, 2026-11-08: "following the
  kick instead of the beat could be fun and dynamic"). The kit lanes show the verse and chorus kick on 1, 1-and, 3
  and 3-and with the snare on 2 and 4, and a syncopated kick under the pre-chorus; a pump on the grid's quarters
  was pumping on the snare's beats and missing the and-kicks. Every pump in the show now follows the kick lane
  (`pulse` with `follow`, the depth scaled by each hit's velocity so the softer and-kicks lift less), every snare
  accent follows the snare lane (`accent` with `follow`: the backbeat, and the fills where they fall), and the
  riser's sixteenths are the fill's own snare roll. The grid still drives the hats' chases and the shapes.
- **Single beams play the music's gaps, as staccato where a lane breaks its pattern** (the owner, 2026-11-08, over
  three watches: "use the music more: here and there a '1 and 2 and' from single lasers in sequence"; "staccato
  lasers occasionally with fills or other uncommon phrases, uncommon relative to the lane around it"). The map's
  guitar lane is straight palm-muted eighths throughout (the transcription does not isolate the licks); the lead
  guitar's answers are in the `other` lane (Basic Pitch on the other stem: its high register has figures around
  beat 2 in verse 2 and plays throughout the bridge), the voice leaves two silent beats at every verse phrase's
  head and beat 2 open in some lines, and the kit has its own breaks (the kick drops out for two beats at 17, adds
  a hit on the and of 4 at 28 and 114). A bar is "uncommon" when its sixteenth pattern in a lane differs from the
  most common pattern of the eight bars around it; the list per lane is how the staccato was placed. In the intro,
  from bar 2, three single cyan beams from the house trusses (one beam of each fan, `mask: 7`) answer the riff's
  three-sixteenth figure on beat 2, firing front truss to back. In the verses no laser is on steadily: a burst is a
  gate (a `strobe` at 10 Hz and 95 % duty with a `level`, which is steady light for its length and dark after it,
  so nothing needs restoring) and a member chase at 4 hits a beat with depth 1 picking one fan at a time, `left-right`
  across the five portal-top fans, `right-left`, `random` (seeded), or `linear` front to back across the three
  ceiling-fan mounts on the eighths of a two-beat gap: verse 1 at 9, 13, 16, 17, 18, 22; verse 2 at 35, 39, 40, 41,
  43, 44, 45, 47, 49; verse 3 at 78, 82, 86, 87, 89, 91, 92; the pre-chorus at 98; and in the choruses, where the
  fans are lit, the chase alone at 28 and 114. Bar 73, where the drums drop out of the guitar break, takes the bar's
  four hard beats: the portal-top cones go flat and answer left side, right side, left, right, the dimmed house
  trusses flash white on each beat, and bar 74 brings the spinning cones back. Captures `target-sk8er-boi-riff-480`
  (bar 4 beat 2), `target-sk8er-boi-lick-480` (bar 9 beat 1, front to back), `target-sk8er-boi-staccato-480` (bar 13
  beat 2, across the stage), `target-sk8er-boi-lick-lr-480` (bar 39 beat 2, a lead figure answered across the
  stage), `target-sk8er-boi-hold-480` (bar 73 beat 2) and `target-sk8er-boi-verse-snare-480` (bar 10 beat 2, the
  legs flashing on the snare under the backlight).
- **The wall leads the pre-chorus** (the owner's amendment of the wall rule, 2026-11-08: in a passage whose content is
  the display it may be the brightest thing; TASTE.md): the waveform under bars 94-100 is at 0.32 with its light at
  0.45, the brightest thing in the frame there by design, and nowhere else.
- **Punctuation.** Entrances land on their bar (the frame with the kick at 1, the wash on the voice at 9, the
  lasers mount by mount as the choruses grow). Every snare fill walks a brightness run across the frame from the
  outside in on its last two beats and lands on the full frame at the downbeat (bars 8, 24, 34, 59, 69, 77, 85,
  106, 118). On the fill bar of every chorus half every spot converges on the point in the air over the pit, holds,
  and bursts back out on the next downbeat (at 111 as the crowd camera cuts in), or stays gathered through the white
  break that follows; the final chord finds them gathered and drifts them together to the point over the back of
  the house. The stops hold and whiten; the drums-out bar dims and stops. The pre-chorus subtracts, then returns
  an element every two bars; bar 101 is the voice alone in the dark with the heads pre-positioned, bar 102 the
  riser (sixteenths on the upstage trusses, the house fans filling in beam by beam, the haze thickening), its last
  beat black; the downbeat of 103 snaps the chorus in with the strobe bar and the blinders. **The kit gets hits**
  (the owner's ask after the second watch, 2026-11-08: "if there's a particular drum fill, hit some strobes or
  lasers on it"): on the two drums-alone breaks the strobe cells flash once on every beat with the kit (a strobe at
  2.5 Hz, the quarter at 150 bpm) and on the stop bar once on each snare; on the last two beats of every fill the
  lit laser fans flash at 8 Hz (a beam strobe, time-bounded so no mask needs restoring) under the frame's run; the
  downbeat after a fill inside a section lands with every spot at double for the beat; the floor Vs hit full on
  every chorus phrase's downbeat; and the blinders are spent a second time at 111, into the crowd camera's lens as
  the convergence bursts back out. **The dosage ledger: strobes on the strobe class at 4 moments (the drop's run,
  the two breaks' beat flashes, the stop's two snare flashes) plus 6 beam strobes on the fills; 2 blinder hits
  (103, 111); 1 blackout (the hole); 2 full-rig laser moments (the drop's first two bars, the final chord's
  convergence); 1 extreme camera angle (the crowd camera on the last chorus's second half).**
- **The wall** never leads: the title card at the start and the end in a display face (`Kristen ITC` bold, a
  marker scrawl, the owner's pick from the five faces rendered at the LED resolution in
  `spike/target-sk8er-boi-title-fonts.png`; see "Title faces by vibe" above), a faint breathing grid in the verses,
  the EQ in pink on the choruses lighting the haze, the kick field on the breaks, rings on the guitar break, the
  waveform in blue on the pre-chorus, a pink frame around the hole.
- **The camera**: a cut on every section change and a creep inside it (wide on the intro while the title reads,
  mid on the verses, low on the choruses, wide creeping on the guitar break, wide closing in slowly through the
  pre-chorus and the hole, low on the drop, the crowd camera for four bars at 111, wide for the chorus's last
  phrase and the ring-out). **The aerial preset was tried on the guitar break and dropped** (the owner, 2026-11-08):
  from the roof at the back of the house the trusses and their covers cross the frame right under the lens and the
  dark floor and crowd give the eye no ground plane, so the shot reads as a clipping angle rather than a view from
  above. For the preset to be usable the floor or the crowd would need light under it (a wash down from the house
  trusses, or the wall's light) or the camera a position clear of the trusses; until then the sheets leave it.


**What the six watches taught, for the next target shows** (the owner, 2026-11-08, calling this one "good enough
for now" with room left):

1. The section is the frame; the phrase is where the content changes. A programme held for sixteen bars reads as
   boring however legible the look. Positions, programmes and laser formations turn over every four bars.
2. The pulse layer follows the drummer, not the grid: pumps on the kick lane's hits (velocity-scaled), accents on
   the snare lane's. A grid pump on a song whose kick is not on the quarters pumps on the wrong beats.
3. Never a fan pulse on lasers: on a laser it swings the aim on the beat.
4. Hits on the kit: strobes where the drums play alone, beam strobes on the fills, a landing at double after a fill.
5. Single beams play the music's gaps, and staccato goes where a lane does something uncommon relative to the bars
   around it (the per-lane sixteenth-pattern scan); the lead riffs live in the `other` lane's high register, not the
   guitar lane.
6. Asymmetry is allowed as a sequence (left-right, right-left, sides), the aim still mirrored; it is what makes a
   staccato read as a phrase and not a flash.
7. When the owner asks for a different flavour, change the geometry and the palette, not the programmes: the
   silhouette verse landed where two reworks of the lattice did not.
8. The wall may lead a scene whose content is the display; the aerial camera needs a lit ground plane before any
   sheet uses it.
9. Dynamism over density: the owner wants more of the song's events on the rig (licks, riffs, pickups, drop-outs)
   rather than more things lit.

The next two are different animals: Someone Like You follows the voice and the piano (a still class with no kit for
most of its length: the map's vocal and piano lanes are the drummer there), and Becoming Insane is the frantic class.

**Two things the sheet needed from the rig**, both in [src/looks.ts](src/looks.ts) and the looks section above:
a section may fire a programme n bars in (`"name@n"`, for the phrase-level events), and a grown programme's speed
or rate now moves in octaves so it stays on the beat grid (the plain factor made a four-beat wave 3.2 beats long at
growth 1 and a chase on eighths 2.5 hits a beat, which the ear reads as drifting). The title programme takes a
`font`. **Two lessons for the planner** from the owner's first watch: the section is the frame and the phrase is
where the content changes (a programme that runs sixteen bars unchanged reads as repetition however good the look),
and a pulse on the fan channel belongs to heads only (on a laser it is aim jitter). One rule of the expansion to
know when writing returns after a convergence: cues at the same beat apply in the order the section lists them, so
an aim that must precede a ballyhoo's arrivals is listed before it. The three older house sheets and the language proof play as before (the golden test); the language proof's
grown chorus now runs its shapes at the written speed at growth 1 and twice it at growth 2.

**Measured** at the drop (bars 103-104 looped: 118 cone lights with the strobe cells and the blinders on, all six
laser mounts, the wall's light at 0.75, haze 0.04/m, the low camera; `SCENE=house TRACK=sk8er-boi
SHEET=target-sk8er-boi-house BENCH_T=164.4 BENCH_BARS=103-104 ...`; `spike/bench-house-target-sk8er-boi.json`):

<!-- target-sk8er-boi-table-start -->
| mode | froxel grid | features | fps | CPU frame avg / p95 (ms) | GPU total avg / p95 (ms) | GPU render | GPU compute |
|---|---|---|---|---|---|---|---|
| froxel | 480x270x160 | all | 130 | 7.72 / 9.60 | **6.58** / 7.06 | 1.17 | 5.41 |
| froxel | 480x270x160 | no-wall-light | 147 | 6.81 / 7.90 | 6.03 / 6.38 | 1.15 | 4.88 |
<!-- target-sk8er-boi-table-end -->

**6.58 ms of GPU at the finest grid on the show's busiest bar** (after the phrase pass; 6.81 before it, the same
frame within a take's spread; the SM clock settled at 2730-2745 MHz, 4 s rows), against the 11 ms budget and a
little under the language proof's everything-lit button bar (7.05 ms: that frame held the strobes and blinders
steady and the wall's light at full; here they are spent on the downbeat and the wall's light is 0.75). The wall's
light is 0.55 ms of the row, as before.

**Captures** (1440p, the sheet's own camera, in [spike/](spike/) as `target-sk8er-boi-<section>-480.png`): `intro`
(bar 4, the title card over the white frame), `verse` (bar 13), `chorus` (bar 27), `break` (bar 33), `inst` (bar
71, the aerial shot), `pre` (bar 99), `riser` (bar 102 beat 3), `drop` (bar 103 beat 1, the strobe and the
blinders), `crowd` (bar 111), `outro` (bar 121, the amber ring-out with the title).

**Against the reference lanes, afterwards** (`maps/sk8er-boi.ref-lights.json`, Joetastic's Beat Saber map; read
only once the sheet was written). The mapper lights every section the same way, eight to twelve fades a bar on
five groups with the ring spinning once a bar from the intro to the outro, so the lanes say nothing about looks or
growth; where a human put the hits and the drop-outs they agree with the sheet closely. The quiet bars are the
same: bar 101 carries one event in the whole map (the hole), bar 51 and bars 32-34 and 67-68 drop two of the five
groups (the stop and the two breaks), bar 93 and bar 110 thin out, and the outro from 119 runs on the centre group
alone (the final chord and the wind-down). The fill bars carry the map's densest bars (24, 59, 77, 85, 118 at
thirteen to fifteen events against nine or ten around them), which are the sheet's fill runs. The drop is the one
place the map changes its vocabulary: bar 102 has 28 events with the laser speeds flicking between 0 and 7 on
sixteenths (the riser) and the speeds jump to their maximum at 164.3 s, the downbeat of 103, where the sheet's
strobe run and blinders land. Two things the map marks that the sheet does not: bar 110 (a half-bar dip in the
last chorus, kick on quarters) and bar 32 (the mapper subtracts a bar before the band stops; the kit lanes say the
band plays through 32). The mapper also ends on a flourish of "on" events over the silence bar 124, where the sheet
goes black.

**A finding for the analysis side.** The map's `identity` letters give the verses and the choruses the same letter
(B), with A for the intro and the guitar break and C for the outro, so a planner working from the letters alone
would wear one look for both; the labels (`verse` / `chorus` / `pre-chorus` / `inst`) and the loudness (verses at
-6 to -7.5 LUFS momentary, choruses at -5, the last at -4.7) carry the structure the show needs. The pre-chorus
label is right; the "sorry girl" bridge is labelled `verse`, which the ear agrees with for the frame.

### Someone Like You (the still class)

[cues/target-someone-like-you-house.json](cues/target-someone-like-you-house.json), written 2026-11-08 and revised
after the owner's first, second and third watches the same day; **the owner's verdict after the fourth: good enough
for now to be the still class's golden reference** ("its pretty good, and we learned some new techniques"):
`?scene=house&sheet=target-someone-like-you-house&track=someone-like-you`. Adele, A major, 4:47, the 155 bars of
`maps/someone-like-you.json` on a grid at 135 bpm (the felt tempo doubled: a chord every two grid bars, the
four-chord figure every eight). This is the harder half of the feel test (section 1, test 3): Sk8er Boi proved the rig
can be loud; this has to prove it can be still and still be a show. The sheet carries its song map (`song_map`), the
rules the still class keeps (`still_rules`), the dosage ledger (`ledger`), the shot list (`shot_list`) and the owner's
watches (`watches`); it refers to the song's lines by their place and never quotes them. The short form:

- **The song, as mapped from the piano and vocal lanes, the loudness and the ear** (the map has no kit, and its
  identity letters lump everything from the first verse to the last chorus as B): the piano figure alone 0-7 (the
  voice's pickup at the end of 7); verse 1 8-31 in three phrases of eight (the third, at 24, the first lift);
  pre-chorus 32-39; **the breath** at 40 (the pre-chorus's last line lands and the song holds its breath for a bar,
  -21 LUFS against -9 after); chorus 1 41-59 (41 the hook, the title line; 52 its second half, sung twice); **the
  turnaround** 60-61 (the piano alone, the one true gap in the first half); verse 2 62-77 in two phrases; pre-chorus 2
  78-86 and the breath at 87; chorus 2 88-103 straight into **the bridge** 104-113 (three belted lines, the loudest
  voice so far; the music halts under the third line's last word, 113 the voice alone); **the hush** 114-121
  (labelled bridge in the map: the hook sung almost alone, the piano one chord a bar on the downbeats, two a bar from
  120); **the build back** 122-129 (the plea, the chords on the beats, the arpeggio returning, a breath at 129); **the
  last chorus** 130-140, the song's one big moment; its second half twice 141-149 (144 the loudest bar of the song,
  145-149 the second time softer, falling bar by bar); the outro 150-154, the piano alone, the figure slowing, the
  final chord on beat 4 of 154 ringing nine seconds past the grid.
- **Ten looks on one axis of colour.** Candle amber `#ffb060` for the voice's wash, gold `#ffcf8a` for the piano's
  columns and keys, warm white `#fff0d0` for the choruses' bloom, white only where the bridge drops the colour out; no
  cold hue anywhere (the map's tags: ballad, melancholic, calm; the vibe table's warmth). `intro` (a dark stage, the
  title card in Gabriola, the calligraphic serif the vibe table proposes for a ballad, its light warming the deck, the
  wash on the band fading up as the piano begins, the piano's keys on the deck-edge lasers), `verse` (tight gold
  columns from the frame onto the band, the amber wash on the singer, the deck line standing as dim gold pipes behind
  the band, the keys very dim under the voice, the house dark, a faint gold frame on the wall), `pre` (the columns
  widened into a paler fan on the stage, the first house truss breathing slowly, the legs low across the room, the
  white shafts rising on the second line), `breath` (no aims, the pulses stop, everything but the wash and the keys
  dims to a floor over the bar while the frame travels), `chorus` (the frame swings from the band to over the crowd
  in warm white during the breath and lands on the hook, then everything opens over two bars: the first house truss
  answering at the stage, the deck line to the sky in gold, the shafts, the piano's keys rising from the deck to the
  portal top and playing out over the crowd, the frame swaying slowly across the house, a slow tilt wave along the
  first house truss, the piano roll on the wall with its light warming the deck), `turn` (the columns return over the
  chorus's trailing syllable and the keys come back down to the deck, up to a quarter for the two bars the voice
  rests), `bridge` (the colour drops out and the movement stops: the frame dark, white shafts
  straight up pounding with the piano's chords, the legs white across the room, the back truss and FOH white on the
  singer from behind the audience, the keys white, a white frame on the wall; under the third line everything but
  the wash falls away), `hush` (one candle: the wash warming back to amber on the singer, the deck line at a glimmer
  lifted by each sparse chord, each chord's notes held together on the keys as a constellation, the voice's line as
  a faint amber waveform on the wall, the one scene the wall leads), `build` (the verse's frame refilling one
  element every two bars: the columns, the pipes, the first house truss, the shafts; the voice's line faint on the
  wall), `outro` (the verse's columns in amber on the piano, the keys up, the title back; over the last figure the
  columns and the pipes lift and gather at the one point in the air over the crowd, landing on the final chord, then
  warm and fade to black over its ring-out with the keys, the title going last).
- **Recurrence with growth, as a bloom.** The three choruses are one look at growth 0, 1 and 2, each opening over
  two bars (fade 8) from the breath bar's floor rather than snapping, with the later ones bringing in what the first
  held back: the second house truss, the legs and a wider keyboard over the crowd at chorus 2; every house truss
  and FOH at the stage, the upstage trusses throwing warm light through the portal over the heads, the keyboard at
  its widest, the sways twice as fast and the roll brightest at the last. The verses are one look at growth 0 and 0.5
  (the legs join). A second laser mount was tried at the last chorus as a canopy of threads over the heads and read
  as a lattice, so the keys are the only lasers, on one mount at a time.
- **The phrase is still the unit of change, at a ballad's pace.** In the verse the pipes open their fan over the
  first phrase and land wide on the second's downbeat, lean out over the heads on the third as the first house truss
  glows in; the pre-chorus widens the frame over the verse's last two bars and raises the shafts on its second line;
  each chorus sweeps the first house truss out over the heads on its second half; the build returns an element every two bars; the fall takes them away one per bar in reverse. One move per phrase,
  every one a sweep arriving on the phrase's downbeat; no chase, can-can, ballyhoo, strobe or blinder anywhere.
- **The piano's part on the lasers** (the owner's first watch: "a little TOO still... what if we had some very dim
  lasers playing the whole piano part... asymmetric lasers"). A new laser mask, `keys`, plays a pitched lane's notes
  on a cluster laid out as one keyboard across the stage: the four deck-edge projectors (the laser Vs at the lip of
  the stage) from the audience's left to its right, nine beams each, the `piano` lane's right hand from A#3 to A4
  (49..70) mapped onto the 36 beams, so every note lights the beam at its pitch and the arpeggio walks across the
  stage left and right as it rises and falls, moving with the chords. Each beam lights at the note's velocity on its
  onset and decays over a beat and a half (a trail of three or four glowing strings behind the figure); in the hush
  and the outro `sustain` holds a chord's beams while it sounds, so each sparse chord is a constellation across the
  stage. The two members of a pair play different beams (the asymmetry is in brightness; the aim stays one,
  mirrored). The keys are very dim (a seventh of full under the voice, a fifth in the choruses, a quarter where the
  piano is alone: the intro, the turnaround, the outro) and white in the bridge. **In the choruses the keys rise
  over the crowd** (the owner's second watch: "the piano line is nice. what if it changed from the bottom to the top
  over the crowd for the chorus?"): the five portal-top projectors play the same keyboard out over the heads, splayed
  into one fan across the house (`fan: -20`, each pair turned outward, with a ten-degree spread per projector, so
  their sectors sit side by side from the audience's left to its right; a positive fan on this cluster turns the
  pairs inward and crosses them, which played the keyboard backwards). The deck's keys hand over across the
  chorus's first two bars, the top's hand back at the turnaround and at the last chorus's fall (148). The test holds
  the order in space: each note's lit beam sits further right the higher the note, on the deck and over the crowd.
- **Slow sways, some of the time** (the owner's second watch: "a little bit more movement to the spotlights... a
  slow wave or sway sometimes? very slow moving and hypnotic"): `sway-pan` (a pan sine of five degrees over eight
  bars, half a cycle from one end of the truss to the other, so the beams drift across the house like a tide) on the
  deck line's pipes from the verses' second phrase and the build, on the frame over the crowd in the choruses, and
  on the columns for the outro's first four bars; `drift-tilt` (a tilt wave of four degrees every four bars along
  the truss) on the first house truss in the pre-choruses and the choruses; `halo` (the columns' pools drifting in a
  slow circle on the band, once every eight bars) in the verses. The last chorus's growth runs them twice as fast.
  The turnaround, the bridge and the hush hold still, so the sways read as a choice.
- **The pulse follows the piano and the voice, never the grid.** The map has no kit (`kit_absent`), so the rig's
  `follow` takes any lane the map carries hits for: a kit lane's events, or a pitched lane's note onsets with the
  notes of one chord (onsets within 30 ms) folded into one hit at the loudest velocity. The piano's arpeggio shimmers
  the frame's columns (`piano-shimmer`: the `other` lane, Basic Pitch on the piano stem with measured velocities,
  eight hits a bar, twelve percent deep), pounds the bridge's shafts and legs (`piano-pound`, deeper), and in the hush
  each sparse chord of the `piano` lane lifts the deck line's glimmer and lets it fall over three beats (`chord-glow`,
  an accent following the lane); the wash on the singer lifts on every sung note and sinks a quarter between them
  (`voice-breathe`, the `vocals` lane), so her lines and her rests are in the light.
- **The gaps are the cue points.** The keys brighten where the voice rests; the breath bars dim and hold while the
  frame travels; the halt in the bridge leaves the voice in one light; the final chord gathers the columns at a point
  in the air over the crowd and fades over the ring-out. For that last one the rig plays a sheet that runs to the
  grid's last bar on to the track's end (`GridData.end` from the map's `track.duration_s`, when it runs at least a
  second past the last bar; the grid extrapolates its last beat's length), so the nine seconds of chord after bar 154
  are heard out under the fading columns, the chord's held note on the keys and the title.
- **The wall** (the owner's first watch: the title brighter; the rings "kinda bland"; the third: "the LED wall should
  generally be brighter, without having too much emitted light"): the title card at the start and the end in
  Gabriola in candle gold at 1.0 and 0.9 with its light into the haze at 0.15 and 0.12 (at the first watch it was
  0.42 throwing 0.25; every wall level of the sheet rose two to three times and every `light` fell, so each throws
  less into the haze than before: the test caps `intensity` x `light` at 0.25); a gold frame (`mask`) under the
  verses and pre-choruses; under the choruses a **piano roll**, the new `roll` programme: the song scrolling past a
  playhead, time across the wall and pitch up it, the voice's melody as a warm white line over the piano's notes as
  gold dashes (brightest at the last chorus, fading to a trace over the fall); the voice's line alone, faint, under
  the build; a white frame under the bridge; the voice's waveform under the hush. **The roll draws like a pen** (the
  owner's second watch: the voice seemed "slightly behind... advancing AFTER the note, instead of as the note
  strikes"). Measured first: the map's vocal onsets against the onset strength of the vocal stem (cross-correlation
  and nearest detected onset, librosa at 5.8 ms frames) sit within about 20 ms of the audio's (the peak at +17 ms,
  the median offset +12 ms, the map a hair early; the piano lane +29 / +16 ms, the `other` lane +35 / +19 ms), so the
  data was not late. The drawing was: it lit a whole note the moment it started, the part still to be sung included,
  so the bright line's head jumped ahead at each onset and then drifted back toward the playhead. Now the part of a
  note already sung is bright and the part to come faint, split at the playhead, with a brighter point where the
  voice is now, so the line's head is the voice and steps to a new pitch as the note strikes. **The wall crossfades**
  (the owner: the changes around bar 8 and bars 60-61 were abrupt): every look's wall programme has an `in` fade equal
  to the look's fade, and a programme with an `in` now dissolves out the one it replaced, each at its own level while
  the wall's intensity moves between them (the rig's wall crossfade), so the verse's frame no longer pops on at the
  title's brightness at bar 8 and the roll fades out under the turnaround's frame at bar 60 instead of vanishing.
  **And an ended programme leaves the wall dark** (the third watch: "bar 7 still has the very bright LED screen
  start"): the title holds thirty beats and ends on bar 7 beat 3, and until the verse's frame at bar 8 no programme
  was in force, so the renderer handed the wall back to the spike's procedural pattern at the title's full level for
  three quarters of a second. Now a programme whose `beats` run out leaves the wall dark until the next one; the
  procedural pattern belongs to sheets that never name a programme (or clear it with `programme: null`). The same
  fix takes out the flash after Sk8er Boi's opening title (half a bar before its verse) and at the very end of both
  shows, where the closing title runs out before the track does.
- **The camera**: wide creeping in while the title reads, mid on verse 1, holding through the pre-chorus and the
  breath, low on chorus 1, wide on verse 2, mid on chorus 2, wide on the bridge, low and close on the hush, mid on the
  build, wide on the last chorus, the crowd camera once looking up at the full rig for the second half (141-144),
  wide for the fall and the outro with one last creep to the final chord. Eleven cuts over seventeen sections, one
  creep each; the aerial preset is not used. **Every cut dissolves over 0.35 s** (the owner's first watch: "in a dark
  song like this it seems like just a bad lighting jump"): a camera cut takes `dissolve` (seconds), and the sheet's
  `look.dissolve` is the default for every cut it makes. The renderer draws the outgoing shot (the camera just before
  the cut, the rig as it is now) into a spare target and mixes it into the incoming shot after the tone mapping,
  fading over the dissolve, so both shots are live; a dissolve frame costs two renders (about 8 ms of GPU) for the
  twenty-odd frames it lasts. (Not so until 2026-11-17: the incoming shot drew the outgoing one's passes, so the 8 ms
  was one shot's scene and the cut landed at the dissolve's end; see "Export a show to video".)
- **The dosage ledger is empty**: no strobe, no blinder, no blackout (the hush is a candle, the end is the
  wind-down), no full-rig laser moment (the keys, dim, on one mount at a time), the crowd camera once.

**Measured** at the last chorus (bars 135-136 looped: 88 cone lights, the keys over the crowd, the wall's roll with
its light at 0.45, haze 0.04/m, the wide camera; `SCENE=house TRACK=someone-like-you
SHEET=target-someone-like-you-house BENCH_T=243 BENCH_BARS=135-136 ...`, 4 s rows, the GPU settled at 2730 MHz;
`spike/bench-house-target-someone-like-you.json`):

<!-- target-someone-like-you-table-start -->
| mode | froxel grid | features | fps | CPU frame avg / p95 (ms) | GPU total avg / p95 (ms) | GPU render | GPU compute |
|---|---|---|---|---|---|---|---|
| froxel | 480x270x160 | all | 113 | 8.87 / 10.10 | **6.62** / 6.95 | 1.13 | 5.48 |
| froxel | 480x270x160 | no-wall-light | 111 | 8.98 / 10.10 | 6.35 / 6.56 | 1.20 | 5.15 |
<!-- target-someone-like-you-table-end -->

**6.62 ms of GPU at the finest grid on the show's fullest bar**, against the 11 ms budget (6.74, 6.82 and 6.67 ms in
the earlier rounds, the same frame within a take's spread: the keys are a handful of dim beams); about the Sk8er Boi
drop's 6.58 ms: fewer laser beams, but every head cluster lit and the wall's light on (0.3 ms of the row, down from
0.5 with the third watch's lower `light`).

**Captures** (1440p, the sheet's own camera, in [spike/](spike/) as `target-someone-like-you-<name>-480.png`):
`intro` (bar 3, the brighter title card over the keys), `title-end` (bar 7 beat 4: the wall dark between the title
and the verse's frame, where the procedural pattern used to flash), `verse` (bar 12, the columns on the band, the keys under the
voice), `lift` (bar 26, the pipes leaning out on the first lift), `pre` (bar 38, the shafts up), `chorus` (bar 46,
the first bloom from low), `roll` (bar 92, chorus 2 from mid: the voice's line and the piano's notes on the wall),
`dissolve` (bar 41, a frame inside the cut from mid to low), `keys-crowd` (bar 97, chorus 2's second half: the keys
fanning out over the crowd from the portal top), `wall-crossfade` (bar 60 beat 3, the roll fading under the
turnaround's frame), `turn` (bar 61, the keys alone), `bridge` (bar 106,
white), `hush` (bar 117, the candle, a chord on the keys, the waveform), `build` (bar 127), `last` (bar 134, the
fullest frame), `crowd` (bar 141, looking up), `outro` (bar 154 beat 4, the final chord with the title).

**What the four watches taught, for the next target shows and the planner** (the owner, 2026-11-08, calling this one
"good enough for now as well... we learned some new techniques"):

1. Still is not stasis. With no lasers and nothing moving between phrases the owner found the show "a little TOO
   still"; a still song still wants a live layer, kept very dim and slow, and stillness reserved for the passages
   that ask for it (here the turnaround, the bridge and the hush), where it then reads as a choice.
2. The lead instrument's part is a laser layer: its notes played one beam per note by pitch across a cluster laid
   out as one keyboard from the audience's left to its right (the rig's `keys` mask). It is asymmetry with intent,
   it follows the music the ear hears, and the owner liked it at once ("the piano line is nice"). For a show with a
   kit the same mask can play a lead guitar's or a synth's line.
3. Growth can be a change of place as well as of size: the keys rose from the deck to over the crowd for every
   chorus and came back down between them.
4. Slow sways (a pan or tilt wave of a few degrees over four to eight bars, a slow halo) on a few lit clusters some
   of the time make a slow show hypnotic rather than static.
5. The wall's content is the song: the title card, a piano roll of the voice and the piano (the `roll` programme),
   the waveform where the voice is nearly alone; plain geometry (the rings) read as bland. The wall reads bright as a
   display while casting little light (TASTE.md amended), and its programme changes crossfade and never leave a gap.
6. Measure before fixing a timing complaint: the voice's lane sat within about 20 ms of its stem, and the lag the
   owner saw was the drawing (a note lit whole at its onset), not the data.
7. In a dark song a camera cut reads as a lighting fault: cuts dissolve (0.35 s here, the sheet's `look.dissolve`).
8. A sheet and its docs refer to a song's lines by their place, never by quoting the lyric.

The rig additions this show asked for, all tested and documented above: `follow` on any lane of the map (a pitched
lane's onsets, a chord folded into one hit); a sheet that runs to the grid's end plays on to the track's end; the
`keys` laser mask with per-member beams; the `roll` wall programme; wall programmes that crossfade at their own
levels and leave the wall dark when they run out; camera cuts that dissolve.

### Becoming Insane (the frantic class)

[cues/target-becoming-insane-house.json](cues/target-becoming-insane-house.json), written 2026-11-08 and revised after each
of the owner's four watches the same day; **the owner's verdict after the fifth: "pretty good", ready to merge, with
work left on the deck and floor lasers' variety** ("okay, i think we're looking pretty good. i still think we have some
work to do on deck and floor laser variety, but pretty good"): `?scene=house&sheet=target-becoming-insane-house&track=becoming-insane`.
Infected Mushroom, 144.6 bpm, A, 7:20, the 272 bars of `maps/becoming-insane.json`. The top of the energy scale: it had to
read as clearly the most intense of the three and still keep enough back for its drops to land. The sheet carries its song
map (`song_map`), the rules the frantic class keeps (`frantic_rules`), the dosage ledger (`ledger`), the shot list
(`shot_list`) and the owner's watches (`watches`); no lyric is quoted. The short form:

- **The song, mapped by ear because the map's sections are coarse** (one `inst` section runs from 0:40 to 3:35, about
  105 bars of builds, drops and breakdowns). The ear was the stems: per-bar and per-beat levels of the Demucs and DrumSep
  stems, the mix's brightness (the risers), the lanes' sixteenth patterns. The guitar's riff alone (0-15); the beat (16)
  with one-bar breaks where the bass drops out and a lick plays (23, 31, 39); the strip, kick and bass alone (40-47); the
  lead and the first peak (48-63); breakdown 1 (64-69); build 1 (70-79), the hole (80), drop 1 (81-112, the guitar
  stabbing on 2-and of every odd bar); build 2 (113-121) and the fake (122-123: it lands on nothing, -35 LUFS); the riff
  returns and the verse over it (124-139); build 3 (140-146), the hole with the voice (147), drop 2 (148-171, the guitar's
  riff throughout, stripped to kick, bass and voice at 164); the anthem, thirty-one bars of sung climb (172-202) to a
  thirty-second snare roll; the hold (203); the anti-drop (204-211: the climb lands on the heavy guitar alone, no drums);
  build 5 (212-219, a two-beat bar at 217) and the final drop landing on beat 3 of 220 out of the snare roll (220-252, the
  loudest of the song, the kick rolling at 248-251); the outro (253-259) and the coda's strings (260-271).
- **Fifteen looks, each its own geometry and palette**: `riff` (amber: the riff note by note on a curtain of single beams
  from the portal top onto the stage, the frame's columns, the guitar's piano roll on the wall, the title card), `groove`
  (UV violet and cyan: a backlight tunnel from upstage pumping on the kick, the legs running on the hats, the kick field
  on the wall), `gap` (a break bar: everything at a glimmer where it stands, the bar's lick on single beams), `strip`
  (cyan sheets of light from the deck, the frame's columns stomping the deck, the bass's waveform), `lead` (magenta and
  white thrown onto the crowd, the plucks and the arpeggio played across the house over the heads), `breakdown` (deep blue,
  still, the wall leading with the pads' waveform), `build` (blue whitening to white, heads at the drop's places with
  their fans closed, two laser mounts at most, the portal-top cones only in the last four bars), `hole` (black),
  `drop` (acid green, magenta and white, lit to the ceiling: the frame pounding the deck, the house lattice back at the
  stage, every laser mount), `anthem` (gold whitening: the voice's melody walking across the house on the lasers, the
  roll of the voice on the wall), `guitar` (blood red and still: horizontal red shafts, the chugs as red blades from the
  deck, the guitar's waveform leading), `outro` (the riff's amber back) and `coda` (warm white gathering at a point over
  the crowd, the title).
- **Recurrence with growth, and never the same drop twice running.** The three drops wear one look at growth 0, 1 and 2,
  each with its own treatment: drop 1 the white strobe and the blinders, drop 2 fast movement (the tunnel three times as
  fast, a beam racing along the house fans in thirty-seconds, a wave down every truss on every beat for two bars, no
  strobe, no blinder), the final drop everything (two beats of strobe-lit dark under the snare roll's end, then on beat
  3 the strobe run, the blinders, all six mounts, the low camera), with the anti-drop between them answering the
  anthem's climb with the blinders alone in red. The four builds wear one look at growth 0, 0.5, 1 and 2.
- **The frantic class's grammar**: the half-phrase is the unit of change inside a drop (formations, programmes and
  positions turn over every four bars); the pumps follow the kick lane, velocity-scaled (four on the floor, and the rolls
  where the kick rolls), the grid only on the five bars where the lane misses a kick the DrumSep stem plays; the snare
  lane's hits accent; the hats run as chases at the hats' rate, eighths in drop 1 and sixteenths in the final drop
  through growth; restraint before the first drop (two laser mounts at most, no strobe), breakdowns subtracting hard.
- **The music's figures on the lasers** (the keys mask): the intro's riff on the curtain three beams a note while it plays
  alone and one once it doubles; the break bars' synth runs and the guitar's pickups on single beams; the lead's plucks
  and the first peak's arpeggio across the house; the riff's return as amber blades on the deck, one a note; the voice's
  melody walking across the house through the anthem, three beams a note over the pads and one with the band; the chugs
  as red blades in the anti-drop, two a note; drop 1's guitar stab as a flash of the deck's blades alternating sides,
  drop 2's riff as blades.
- **Lasers from the stage out at and over the audience, moving and rotating** (the owner's first and second watches):
  the portal-top fans change formation every half-phrase in the drops: the tunnel of spinning cones (at most four bars, its
  fastest spin at most two), flat fans dipping toward the audience in a wave along the row, windmills turning opposite ways
  on the two sides, three two-bar stares straight into the lens with a sweep across it (109, 160, 249); the house trusses'
  fans sweep between the stage and the heads, the high fans turn, the canopy swings, the FOH pair swing under the crowd
  camera, four bars at a time with stillness between; the trusses zip pair by pair (a staggered aim, the old app's
  zipper).
- **The deck's lasers as sheets** (the owner's reference photo of flat wide laser emitters): cyan sheets in the strip,
  white and magenta blades on drop 1's stabs, the riff's blades, red blades in the anti-drop, white sheets at the anthem's
  peak and under the final drop, a last fold in the coda. Their motion is small and never back and forth (the owner's
  fourth watch: "just waving back and forth isn't" good): a pair of beams walking along the fans, the sheets filling in
  blade by blade, a slow one-way turn, the notes themselves.
- **The wall**: the title in Agency FB bold (the vibe table's tall condensed face for frantic electronic; Unispace bold and
  Magneto bold were offered and not asked for) in amber at both ends; the guitar's piano roll in the intro and the riff's
  return, the kick field in the groove, the bass's waveform in the strip, the voice and the synth's roll in the lead, the
  pads' waveform leading the breakdown, rings rushing in on the builds, the EQ on the drops (brightest on the last), the
  voice's roll through the anthem, the guitar's waveform leading the anti-drop. It never changes inside a dissolving cut
  (the owner's first watch: at 123-124 it lit up in the old shot just before the cut and drew the eye there). The roll's
  melody line is one melody now (below).
- **The camera**: hard cuts on the drops and on the beat's arrival; the low camera spent on drop 1 and on beat 3 of the
  final drop, the crowd camera once (237-244, the busiest phrase); creeps between; dissolves into the breakdown, the riff's
  return (cut on the guitar's creeping in at 123 beat 3), the anthem and the coda, the outro's shot cut inside the black
  that ends the final drop; never the aerial.
- **The dosage ledger**: the strobe class at 2 drops (81, 220 beat 3) and 5 build runs, one per build (79, 121, 146, 202 in
  thirty-seconds, 220 beats 1-2), plus one flash on the hit that opens each hole (80, 122, 147, 203); 4 beam strobes on
  fills (104, 163, 236, 250-251); 3 blinder spends on three different drops (81, the anti-drop's 204 in red, 220 beat 3);
  3 true blackouts (80, 122-123, the cut to black on 252 beat 3) and 2 holds with the singer lit (147, 203); every mount at
  each drop's downbeat; the low camera twice and the crowd camera once.

**Measured** at the busiest stretch (bars 238-239, the final drop's crowd phrase: 96 cones, all six laser mounts with the
deck's sheets, about 300 beam cylinders in the haze, the wall's EQ lighting it at 0.4; `SCENE=house TRACK=becoming-insane
SHEET=target-becoming-insane-house BENCH_T=389.9 BENCH_BARS=238-239 ...`, 4 s rows, the GPU settled at 2730-2745 MHz;
`spike/bench-house-target-becoming-insane.json`):

<!-- target-becoming-insane-table-start -->
| mode | froxel grid | features | fps | CPU frame avg / p95 (ms) | GPU total avg / p95 (ms) | GPU render | GPU compute |
|---|---|---|---|---|---|---|---|
| froxel | 480x270x160 | all | 105 | 9.52 / 11.30 | **7.62** / 8.14 | 0.96 | 6.66 |
| froxel | 480x270x160 | no-wall-light | 114 | 8.77 / 10.60 | 7.06 / 7.66 | 1.14 | 5.93 |
<!-- target-becoming-insane-table-end -->

**7.62 ms of GPU at the finest grid on the show's busiest bars**, against the 11 ms budget, the heaviest of the three
target shows (Sk8er Boi's drop 6.58 ms, Someone Like You's last chorus 6.62) and a little over the language proof's
everything-lit button bar (7.05 ms): every mount lit with the sheets' two edge cylinders each in the haze. The wall's light
is 0.56 ms of it.

**Captures** (1440p, the sheet's own camera, in [spike/](spike/) as `target-becoming-insane-<name>-480.png`): `intro`
(bar 4), `groove` (26), `gap-lick` (31), `strip-sheets` (44), `lead` (52), `peak` (60), `breakdown` (66), `build` (78),
`hole` (80 beat 3), `drop1` (81), `lens-stare` (109 beat 3), `riff-return` (128), `drop2` (148), `anthem` (176),
`anthem-peak` (200), `guitar` (206), `build5` (218), `drop3-gate` (220 beat 2), `drop3` (220 beat 3), `drop3-phrase` (225),
`crowd` (240), `outro` (256), `coda` (266).

**Against the reference lanes, afterwards** (`maps/becoming-insane.ref-lights.json`, Rexxz's Expert+ Beat Saber map; read
only once the sheet was written). Unlike the Sk8er Boi map, this one changes its density and its light groups with the
sections, and it agrees with the map by ear almost boundary for boundary: the beat entering at 16 (from 16 events a bar on
three groups to 40 on five), the break bars at 23, 31 and 39 (31 and 39 a burst of laser-speed changes on the synth's run,
where the sheet plays the run on single beams), 36's stab bar thinner, the strip at 40-47 halving the density, the lead
and the first peak denser (48-63), the quietest bars of the song at 69-71 inside the breakdown, build 1 on a single group
with the laser speeds flicking through 79, the fake at 122 with one event in the whole bar, the riff's return sparse,
build 3 alternating, the hole at 147, the anthem's first sixteen bars on two groups with the density doubling at 188, the
roll's climax at 202, the anti-drop at 204-210 on a single group, the fill into build 5 at 211, the peak of density at
219-220 and the final drop's fill at 236 and kick roll at 248-251 as bursts of controls. Where they part: the mapper
lights bars 80 and 203 as risers where the sheet blacks out or holds the singer alone, bursts at 155 where the sheet
holds the voice, intensifies drop 1 at 105 where the voice leaves (the sheet changes its content there but not its
density), keeps the outro busy where the sheet goes back to the riff's amber, and ends on a flourish at 271 where the
sheet fades to black. The show was not changed to match them.

**Findings for the analysis side**: the map's sections are coarse (one `inst` section from 0:40 to 3:35 lumps four
builds' worth of material; the `verse` and `chorus` labels from 3:35 on are closer); the kick lane misses kicks the DrumSep
stem plays four to the bar (bars 27, 49-51, 81 and 82, the last two drop 1's downbeat; the pumps there run on the grid);
the vocal lane doubles the voice at the octave on many notes (two notes struck together), which a renderer joining notes
in onset order zigzags through.

**What the five watches taught, for the planner and the next shows** (the owner, 2026-11-08):

1. A frantic show is still a show of restraint: two laser mounts at most before the first drop, the builds without the
   lattice the drops bring, the breakdowns still; every drop its own treatment.
2. Lasers are the frantic class's motion, and they can point out at and over the audience: fans dipping toward the crowd,
   windmills, stares into the lens (two bars at most), sweeps, staggered arrivals. Spinning cones at the camera are cool
   but never long (four bars, the fast spin two).
3. Motion is one small thing at a time, not waving: on the deck's lasers a walk, a fill, a slow one-way turn, the notes;
   back-and-forth shapes read as bobbing. Four bars of motion, then stillness.
4. Sheets of light (flat blades with two laser edges and a fill between) are a vocabulary of their own, best from the
   ground.
5. The keys light more per note where the instrument plays alone, and the same part can move to another mount on its
   return (the riff on the curtain, then on the deck's blades).
6. Check the rig's geometry by eye up close: the beams did not leave the lenses, and a pair's laser roll was not
   mirrored, both since the vocabulary landed.
7. The stage is dark until the show starts.

**The rig additions this show asked for**, all tested and documented above: every beam leaves its fixture's lens (the
haze cones, the froxel lights and the laser cores started at the mount point, 0.36 m behind the yoke's pivot, so a
sideways beam left its fixture a third of a metre off the lens: `emitterPos`); a laser formation's roll and ring layout
follow the frame's handedness (mirrored pairs); an explicit `roll` folds the spin so far into its move; `stagger` on aims;
`blade` (sheet lasers); `width` on the keys mask; the house's stage lasers list `blinder` and the deck-edge Vs
`over-crowd`; the wall roll's `line` draws one melody (the highest note sounding, never joined across more than an
octave); the stage stays dark until the show is first played or seeked.

### Losing My Religion (the slow class)

[cues/target-losing-my-religion-house.json](cues/target-losing-my-religion-house.json), written 2026-11-08 and revised
after each of the owner's two watches the same day; **the owner's verdict after the third: good enough, like the other
three** ("okay, i think we're good with this one just like the others"):
`?scene=house&sheet=target-losing-my-religion-house&track=losing-my-religion`. R.E.M., 125 bpm, A minor, 4:29, the 138
bars of `maps/losing-my-religion.json`. The fourth hand-written show and the first on a fresh song: none of the three
golden sheets was a starting point, only what they taught, applied from the first draft (the keys layer for the lead
instrument, the voice's rests, pulses on the real hits, growth as a change of place, the wall's content as the song,
dissolves, restraint by class). The sheet carries its song map (`song_map`), the rules the slow class keeps
(`slow_rules`), the dosage ledger (`ledger`), the shot list (`shot_list`) and the owner's watches (`watches`); no lyric
is quoted. The short form:

- **The class from the map: slow.** The quietest master of the set (-13.7 LUFS integrated, momentary p10/p50/p95
  -18.5 / -13.8 / -11.5: a seven-LU range with no drop and no chorus more than two LU over its verse), a lean kit (the
  kick on 1, 2-and and 3, the snare on 2 and 4 only, the hats on the eighths, the toms only as pickups at the ends of
  phrases), folk rock first by the tags. It sits between Someone Like You (no kit at all) and Sk8er Boi (150 bpm at -5.8
  LUFS): one move per two bars, one or two laser mounts, never a strobe or a blinder, shallow pumps on the kick lane.
- **The song, mapped by the chords, the voice's rests and the stems**, because the map's sections are coarse (every
  verse, chorus and the bridge carry one identity letter, and its second chorus starts eight bars early, below): the
  intro's riff twice (0-8, the voice's first note on the downbeat of 8); two verses, each in two halves, the first half
  without the strings and the second with them entering under a crash, each ending on the refrain over the Dm-G turn
  (9-24 and 25-40, 49-64 and 65-80); three choruses (41-48, 81-88, and the last twice through at 113-128, the loudest
  bars); the break (89-92: the snare and the voice out, the mandolin's descending line alone over the kick); a four-bar
  climb into verse 3 (93-96, the snare back with a crash on beat 3 of 96); verse 3 with the strings throughout (97-112);
  the outro with the drums gone (129-137).
- **Seven looks on one palette axis from night to candle** (indigo, steel blue, candle gold, straw, warm white; white
  only in the break and the climb): `intro` (the riff on the deck's fans tilted out over the heads in gold, the title),
  `verse` (one warm-white spotlight on the singer from the FOH truss for every sung note, an indigo backlight pumping on
  the kick, the deck's dim fans with a beam stepping on the kick, a night sky on the wall), `strings` (a steel-blue
  canopy over the crowd, the voice's melody high over the house from the high truss, the deck a low horizon or four
  pillars, aurora curtains on the wall), `chorus` (the frame over the crowd in straw, the mandolin over the crowd from
  the portal top, violet sheets from the deck filling blade by blade, the ridgeline of the mix on the wall), `break` (the
  mandolin's line alone and white from the deck, its notes falling onto a key line on the wall), `climb` (an element a
  bar, gathering at one point over the crowd on the crash, a tunnel born on the kick and the snare), `outro` (the deck's
  fans filling in over the heads beam by beam and rising to the sky, the title again). Each recurrence is the same look
  at growth 0, 1 and 2, the deck in a new formation and the lead on a new mount.
- **The lead instrument on the lasers where it leads** (the keys mask on the guitar lane, note by note): the intro's
  riff on the deck; its answers in the voice's rests, leaping from the deck to the portal top and out over the crowd for
  those beats; the choruses over the crowd; the break's line in white. Where it only strums under the voice its eighths
  flared the same beams over and over (the owner's second watch), so there the deck steps a beam along its fans on
  every kick, its path changing each phrase (along the fan, pairs in from the edges, a seeded hop, pairs out from the
  middle for the turn), and the strings' high truss draws the voice.
- **The voice**: the spotlight on the singer from the first sung note to the last, out in the break where the voice is;
  the melody drawn high over the house under the strings, each note held while it sounds; the refrain (the title line)
  walking over the crowd on single beams by pitch from the portal top.
- **The drums drive the rig wherever they play** (the owner's first watch): the kick lane pumps the backlight and the
  frame, gently on the canopy; the snare flashes the portal legs low across the room in the verses and the white shafts
  in the choruses, and lifts the frame's columns and the house trusses; the crashes lift the house trusses; the deck
  pulses on the kick; the toms' pickups fire three single beams front to back on beat 4, eleven runs; the break and the
  outro stay still.
- **The deck's lasers carry the variety** Becoming Insane left open, one small motion at a time and never back and
  forth: the keyboard skimming the heads, dim fans with a beam stepping on the kick, a low horizon with a ripple and a
  walking pair of beams, four pillars filling into fans and leaning out over the heads, sheets filling blade by blade
  and turning a quarter, sheets leaning out over the heads, the white line, the fill and the rise to end (the test holds
  at least ten distinct formations through the song).
- **The wall** wears six programmes of the second set and only the title from the first (the owner's first watch: not
  the same ideas in every song): the title in Georgia italic, candle gold (the vibe table's serif for warm acoustic
  rock), at both ends; stars twinkling on the hats under the verses, aurora rising with the loudness under the strings,
  the chords as triangles on the twelve-note clock under the refrains, the ridgeline on the choruses, the falling notes
  in the break, the tunnel in the climb; its light into the haze stays low (light times intensity at most 0.12).
- **The camera**: every cut a 0.35 s dissolve and a creep per section; the low camera on chorus 1 and verse 3, the crowd
  camera once (121-124, the last chorus's second time through), never the aerial.
- **The dosage ledger**: no strobe, no blinder, no blackout; eleven tom-pickup runs and one convergence (96 beat 3); one
  or two laser mounts at a time, three in the last chorus's second half.

**Measured** at the busiest stretch (bars 121-122, the last chorus's second time through under the crowd camera: the
frame, the house trusses' gold canopy, three laser mounts with the deck's sheets, the ridgeline on the wall;
`SCENE=house TRACK=losing-my-religion SHEET=target-losing-my-religion-house BENCH_T=231.5 BENCH_BARS=121-122 ...`, 4 s
rows, the GPU settled at 2730-2745 MHz; `spike/bench-house-target-losing-my-religion.json`):

<!-- target-losing-my-religion-table-start -->
| mode | froxel grid | features | fps | CPU frame avg / p95 (ms) | GPU total avg / p95 (ms) | GPU render | GPU compute |
|---|---|---|---|---|---|---|---|
| froxel | 480x270x160 | all | 122 | 8.21 / 13.60 | **6.41** / 11.60 | 0.92 | 5.49 |
| froxel | 480x270x160 | no-wall-light | 133 | 7.51 / 12.70 | 5.94 / 10.63 | 0.92 | 5.02 |
<!-- target-losing-my-religion-table-end -->

**6.41 ms of GPU at the finest grid on the show's busiest bars**, against the 11 ms budget, the lightest of the four
target shows' busiest moments (Sk8er Boi's drop 6.58 ms, Someone Like You's last chorus 6.62, Becoming Insane's final
drop 7.62). The p95 is the dissolve into the crowd camera on the loop's downbeat (two renders a frame for 0.35 s of
every 3.8 s loop), not the show's load. The wall's light is 0.47 ms of it.

**Captures** (1440p, the sheet's own camera, in [spike/](spike/) as `target-losing-my-religion-<name>-480.png`): `intro`
(bar 4), `verse` (12 beat 2), `answer` (21 beat 3, the mandolin over the crowd in the voice's rest), `strings` (30),
`refrain` (38 beat 2), `tom-run` (40 beat 4), `chorus` (46), `verse2` (58), `strings2` (70), `chorus2` (84), `break`
(90), `climb` (95), `converge` (96 beat 3), `verse3` (100), `last-chorus` (117), `crowd` (122), `outro` (132),
`outro-rise` (136).

**No reference lanes for this song**: `maps/` has no Beat Saber lights for it and none were fetched, so there is no
comparison afterwards.

**Findings for the analysis side**: the map's sections are coarse (verse 9-40, chorus 41-47, verse 48-72, chorus 73-88:
every verse, chorus and the bridge one identity letter, and the second chorus starting at 73 where the chords and the
voice put it at 81); the guitar lane (MuScriptor on the mix, labelled acoustic guitar) carries the mandolin and the
acoustic guitar together as eighth-note chords, so the mandolin's own lines come out only as the chords' top voices;
the vocals' entrance moment sits a bar early (bar 7, confidence 0.25; the first sung note is the downbeat of 8).

**What the three watches taught, for the planner and the next shows** (the owner, 2026-11-08):

1. Wherever the kit plays, the rig plays it: the kick, the snare and the crashes each drive something, even in the slow
   class; a slow show is slow in its moves and its dosage, not in its response to the drums.
2. The wall needs many programmes, so that no two songs wear the same ideas; a song's wall comes from what its map
   carries (its kit, its chords, its notes, its loudness).
3. A part that repeats should not flare the same beams over and over: play the lead note by note where it leads, and
   where it only accompanies, give the lasers another pattern driven by the same music (a beam stepping on the kick, the
   voice's melody).

**The rig additions this show asked for**, all tested and documented above: nine wall programmes (`drums`, `ripples`,
`ridge`, `rain`, `chords`, `tunnel`, `stars`, `aurora`, `scope`) with every lane's hits, the map's chords and the beat's
length handed to the wall, and a showcase sheet that plays them in turn (`showcase-wall-house`); the mask chase's
`follow`, a step on each hit of a lane instead of a rate.

### Children (the mid class)

[cues/target-children-house.json](cues/target-children-house.json), written 2026-11-08 and revised after the owner's first
watch the same night; **the owner's word after the fixes: "lets send this back to main and set to merge"**, the first trance
show and the mid class's golden reference: `?scene=house&sheet=target-children-house&track=children`. Robert Miles, the
original version, 133.3 bpm, F minor, 6:41: the 211 bars of `maps/children.json` and seventeen lead-in bars before them
(below). The sheet carries its song map (`song_map`), the rules the mid class keeps (`mid_rules`), the dosage ledger
(`ledger`), the shot list (`shot_list`) and the owner's watches (`watches`). The track is instrumental. The short form:

- **The class from the map: mid.** 133 bpm with a plain four-on-the-floor kick, a clap on 2 and 4 and the hats on the
  eighths, four one-beat snare fills and one four-bar roll; terraced dynamics (the beat sections on one plateau at -11 to
  -13 LUFS momentary, the intro at -21 to -30, the breakdown at -19 to -27, and the drop out of the breakdown returning to
  the plateau, not above it); euphoric and dreamy by the tags. Denser and faster than Losing My Religion, far gentler than
  Sk8er Boi or Becoming Insane: one move per bar, three laser mounts at most but on two full moments, the strobe only at the
  roll's end into the drop, one blinder hit on the climax, medium pumps on the kick.
- **The song, mapped by the stems, the kit and the riff's lane** (the map's sections are coarse: one `inst` section from 62
  to 166 s, the breakdown labelled a verse, most of it identity C): the beatless opening (0-33 s: a wind, a pad swelling
  in at 4.5 s, an airy layer at 19.4 s); the riff alone (2-17); the bass's entrance with a soft shaker (18-33); a two-bar
  gap with a riser (34-35); the kick landing without the bass (36-51); the bass back (52-67, a fill on 67); the lift, the
  full groove brighter (68-98); the turn, the kit out and the riff up an octave (99); the breakdown, 36 real bars (100-140:
  the riff's high variant, the bass's sub back at 113, the strings' held notes from 124); the snare roll (141-144); the drop
  (145-152); the lead, the piano resting under a synth lead (153-176); the climax, the riff back doubled with a melody
  (177-192); the outro, the riff alone over the pad (193-210) and its ring-out to 401 s.
- **Thirteen looks, each its own geometry and palette**: `dawn` (the opening: the portal-top fans descending from the sky,
  the moon glow, the noise on the wall's oscilloscope, the title), `riff` (the riff's keyboard over the crowd in aqua),
  `tide` (pale-blue pools on the crowd swelling with each bass note, the shaker twinkling on the legs), `gap`, `beat` (violet
  over the crowd, a beam stepping along the portal-top fans on every kick), `groove` (indigo columns, rose pipes on the
  bass, a lilac ceiling of beams over the heads, rose sheets from the deck), `lift` (white and sky blue, worn at growth 0, 1
  and 2 by the lift, the drop and the climax), `turn`, `float` (pearl white, the colour out, the riff high over the house),
  `strings` (a lilac canopy over the heads from the side walls), `build` (white, at the drop's places with the fans
  closed), `lead` (magenta and cyan: a cyan ceiling walking on the hats, magenta windmills, the synth lead's slow notes
  high over the house, magenta sheets from the deck) and `outro` (the opening's blues).
- **The riff note by note only where it leads** (the keys mask on the `guitar` lane, which carries the piano's riff
  throughout: MuScriptor calls it an acoustic guitar to bar 66 and a distorted guitar from 68): alone and under the tide over
  the crowd from the portal top, two beams a note while it plays alone; its octave at the turn and its high variant through
  the breakdown high over the house from the high truss, held; its return in the climax split by register (the highs over
  the crowd, the lows rising from the deck); alone again in the outro from the deck. Where the kick drives and the riff only
  repeats, a beam steps along the fans on every kick and the portal top changes one thing every four bars (cones turning, the
  colours walking, the side fans dipping into the back of the house while the centre holds, a two-bar windmill, a
  convergence over the pit, a refill from the middle).
- **The drums drive the rig wherever the kit plays**: the kick pumps the frame and the deck line and the deck's lasers in
  brightness; the clap lifts the house trusses and flashes the white shafts; the hats fall down the portal legs; a crash
  lifts a truss; each one-beat fill (67, 83, 160, 176) strobes the lit fans for its beat and runs across the frame; the
  snare roll pumps the build.
- **The beatless opening is one motion and the breakdown stays live.** The opening's fans appear with the pad, fill in from
  the middle and descend over 29 seconds from the sky to lie over the crowd as the riff begins. In the breakdown the grid
  runs at double time (bars 100-109 at 267 bpm) and wobbles (110-111 and 118-129, between 122 and 273 bpm), so nothing that
  counts beats runs across the wobble: the riff, the bass's tide, the airy layer on the pipes and the strings' canopy
  (rippling only once the grid steadies at 130) carry it.
- **The wall** wears eleven programmes in turn, never the same two sections running: the oscilloscope under the noise, the title
  in Century Gothic (the vibe table's face for dreamy electronic) on the airy layer and again at the end, the riff's piano
  roll, a night sky flaring on the shaker, ripples on the kick and the clap, the mix's ridgeline, the EQ on the lift, the
  drop and the climax, the riff's notes falling in the breakdown, aurora under the strings, a tunnel born on every hit of the
  roll, the kit played on the wall under the lead, the riff's roll again in the outro.
- **The camera**: a creep per phrase and a cut per section, dissolves in the dark passages, hard cuts where the beat
  arrives (36, 68, 145, 177), the crowd camera once (185-188), never the aerial.
- **The dosage ledger**: the strobe class once (the roll's thirty-seconds into the drop's downbeat); four beam strobes on
  the fills; one blinder hit (177); no blackout; two full-laser moments (the drop's first two bars, the climax's second
  half).

**The owner's first watch** (notes while watching, 2026-11-08), each measured before anything changed: the deck's sheets
leaning toward the crowd (82-85) were cut off, because the over-crowd job from the deck's 0.35 m runs almost level and every
beam ended 4 m out at the crowd's front face (they now come level and lean thirty degrees up, clear of the front row); the
fans staring into the lens (90) looked cut off on screen, though they ran on 12 m behind the camera, because the haze grid
starts 2 m in front of the lens and a beam passing that close loses its glow on a flat plane (now a convergence over the pit;
the same check moved the dip at 80 off the wide camera's lens); and the chords wall programme should go. The owner then
called it ready for main, with a render-quality pass on the haze, the bloom and the lasers as the next ask.

**Measured** at the busiest bars (145-146, the drop's first two bars: all six laser mounts, 276 beams lit, the lift's heads at
growth 1, the EQ lighting the haze; `SCENE=house TRACK=children SHEET=target-children-house BENCH_T=275.558 BENCH_BARS=145-146
...`, the GPU settled at 2730-2760 MHz with nothing else on the card; `spike/bench-house-target-children.json`):

<!-- target-children-table-start -->
| mode | froxel grid | features | fps | CPU frame avg / p95 (ms) | GPU total avg / p95 (ms) | GPU render | GPU compute |
|---|---|---|---|---|---|---|---|
| froxel | 480x270x160 | all | 119 | 8.41 / 9.70 | **6.58** / 6.72 | 1.08 | 5.49 |
| froxel | 480x270x160 | no-wall-light | 130 | 7.67 / 9.10 | 5.98 / 6.18 | 1.18 | 4.80 |
<!-- target-children-table-end -->

**6.58 ms of GPU at the finest grid on the show's busiest bars**, against the 11 ms budget: the same as Sk8er Boi's drop
(6.58), under Becoming Insane's final drop (7.62). The wall's light is 0.6 ms of it.

**Captures** (1440p, the sheet's own camera, in [spike/](spike/) as `target-children-<name>-480.png`): `dawn` (bar -10, the
fans pointing at the sky over the oscilloscope), `title` (-4), `riff` (12 beat 2), `tide` (22), `gap` (35 beat 3), `beat`
(38), `pillars` (46), `groove` (56), `fill` (67 beat 4), `lift` (70), `cones` (73), `dip` (80 beat 3), `lean` (86, the
deck's sheets over the heads after the fix), `converge` (90), `turn` (99), `float` (104), `strings` (132), `build` (143),
`strobe` (144 beat 3), `drop` (145), `lead` (158), `lead-keys` (165), `blinders` (177), `climax` (183), `crowd` (186),
`climax-full` (190), `outro` (197), `outro-title` (207).

**What the watch taught, for the planner and the next shows**:

1. Check where every beam ends and how near the lens it passes, not only where it points: from the deck's height the
   over-crowd job runs into the crowd's front face 4 m out, and a beam within 2 m of the camera loses its haze glow at the
   froxel grid's near plane. The test now holds every lit laser's centre beam to 10 m and keeps it out of the frame's first
   2.5 m.
2. A song with a beatless opening still needs a show there: one slow motion carried over the whole passage (a descent, a
   fill) reads as purposeful where a held state would read as waiting.
3. Where the grid wobbles (a breakdown's beat tracker), write programmes that follow the music's own events (the lanes'
   notes and hits, fades) and keep anything beat-counted out of the wobble.

**The rig addition this show asked for**: lead-in bars (`withLeadIn` in [src/cues.ts](src/cues.ts)). A sheet whose window
starts below the map's first bar gets the grid extended backward at that bar's beat length, four beats a bar numbered -1,
-2, ..., the earliest bar cut at the track's start; `buildShow` uses it, so a sheet that starts on the grid gets the grid
unchanged (Children's map has no grid before 29.8 s; its sheet starts at bar -17, 0.37 s).

**Findings for the analysis side**: the map's sections are coarse (above); the grid runs at double time through bars
100-109 and wobbles at 110-111 and 118-129 inside the beatless breakdown, so grid bars and the music's bars part there (the
breakdown is 36 real bars on 45 grid bars); no grid before 29.8 s; MuScriptor labels the piano an acoustic guitar and then a
distorted guitar (bar 68, where a synth doubles it), so the `guitar` lane is the piano's riff; the genre tag reads psytrance
where the ear says dream trance; the vocals stem carries the airy pad (no voice), so the map rightly has no vocal lane. No
Beat Saber lanes were fetched for this song.

### Sandstorm (the fast class, electronic)

[cues/target-sandstorm-house.json](cues/target-sandstorm-house.json), written 2026-11-08 and revised after each of the
owner's two watches the same day; **the owner's verdict after the second revision: "lets call sandstorm done for now"**,
the branch back to main to merge: `?scene=house&sheet=target-sandstorm-house&track=sandstorm`. Darude's Sandstorm (radio
edit), 136.07 bpm, E minor, 3:46, 126 bars on the sheet's own grid. The fifth hand-written show and the first on a pure
synth riff over four on the floor. The sheet carries its grid (`grid`), its song map (`song_map`), the rules the fast
class keeps here and how this show differs from Becoming Insane (`fast_rules`), the dosage ledger (`ledger`), the shot
list (`shot_list`) and the owner's watches (`watches`). The short form:

- **The grid, fitted to the record because the map's is wrong where the show needs it.** The map reads the riff-only intro
  at 99-550 bpm (bar 0 at 99, the snare roll's bars at 270-550), the kick-less breakdown in three-beat bars at about 100,
  and starts its first drop's bars on the half beat. A beat-by-beat track of the Demucs drum stem's kicks gives a steady
  136.066 bpm (3.5 ms rms over the first drop, 136.062 over the last two) with one sloppy splice of the radio edit between
  61.5 and 63.7 s: a beat more than a bar, and the audio after it 44 ms early (the three mp3 frames ffmpeg skipped are
  likely there). So the sheet's grid has bar 0 on the opening hit at 1.578 s (the first drop's first kick lands on bar 16
  within a millisecond), a five-beat bar 34, and a second segment anchored on the kick at 63.713 s (the second and third
  drops' first kicks within 3 ms of bars 84 and 108). On it the crash lane marks every four bars from each drop's
  downbeat.
- **The song, mapped by ear from the stems** (the map's sections are meaningless for an instrumental: verse and chorus
  labels, most of the song one identity letter): the riff alone and rising from -28 LUFS (0-9), build 1's snare roll
  (10-15), drop 1 (16-43, the splice inside it) and roll 1 (44-47), the breakdown (48-77: near silence, a tom fill and
  booms at 52-54, the bass arriving on a boom at 56, booms at 63-64, 68, 71-72, the riff's filter closing to its darkest at
  77), build 2 (78-83, eighths to thirty-seconds), drop 2 (84-97) and roll 2, the variation (100-103, the riff's other
  figure), roll 3 (104-107, the loudest bar at 107), drop 3 (108-120) and roll 4, the last hit (124) and the ring-out.
  The riff turns (climbs from B to E and down through D, C and A) on the second bar of every four.
- **The class: fast, with Becoming Insane's drop grammar.** 136 bpm against Becoming Insane's 144.6; every drop flat at -7
  to -8 LUFS momentary; one kit pattern (the kick on every beat, the offbeat hat, a crash every four bars, the snare only
  in the rolls); one riff and nothing else. Its energy is one relentless figure, not Becoming Insane's density and
  contrast: restraint before the first drop, builds that whiten, each drop its own treatment (drop 1 the strobe and the
  blinders, drop 2 fast movement, drop 3 everything), deep pumps on the kick lane's own hits, the four-bar phrase the unit
  of change.
- **How it differs from Becoming Insane** (psytrance with guitars and a voice, fifteen looks, many palettes): one idea
  developed, one drop look worn three times at growth 0, 1 and 2; one palette, sand and storm (amber, gold, white, ice,
  cyan; night blue in the breakdown; no green, magenta or red); the riff always on the lasers (its repeated B steps a beam
  along the fans, the path changing every phrase; its turn played by pitch across the stage, three beams a note); the
  rolls an event each (the frame, the legs and pairs of beams hit for hit, the wall's warp and mosaic); every motion one
  way and on the phrase.
- **Six looks** (`intro`, `build`, `drop`, `night`, `dunes`, `end`), a hundred programmes, fifteen sections, ninety flat
  cues (the booms and the signature).
- **The signature** (the owner's first watch: "bar 8 has the iconic sandstorm sound for the first time"): a boom on a
  bar's beat 4 and another on the next downbeat, the drum stem's sub band up 30 dB and a low E ringing a bar and a half
  (7-8, 11-12, 63-64, 71-72), is its own gesture and only there: the laser bar leaps to the sky in white on the pickup with
  one flash of the strobe bar, every free mount bursts to the sky on the downbeat, the beams sink over the crowd and fade
  as the boom rings out. The breakdown's booms (52-54) climb through the laser mounts, one boom each, then all of them
  with the white shafts on the low C of 54.
- **The laser bar** (added for this show at the owner's question whether the rig wants more laser heads): eight heads
  along the deck front; in the drops it walks among high over the crowd, the sky and across the room every half bar,
  orbits a slow circle a bar, flies up, across and out head by head a bar a move, rises through each roll, or holds with
  the riff stepping along its beams.
- **Motion at a middle dosage** (the first watch: lasers lit and still for many bars "don't DO much"; the second: the
  revision's always spinning and moving "might be slightly too much", "somewhere in between"): in the drops one or two
  laser mounts move at a time, in turn by phrase, the others lit with the riff stepping along their beams; the portal-top
  fans rise to the sky, open like a book, roll with the sand wind, spin as a tunnel (four bars at most) or turn as
  windmills, one gesture a phrase; the deck's blades fill, turn a quarter, step on the kick; two head clusters move every
  phrase.
- **The wall**: the title in Eras Bold ITC (sand) at both ends; the generative set seeded by the track's own hash: the
  song's mandala through drop 1, the harmonograph in the breakdown, the song's one weave in drop 2, a mandala stepping on
  every beat in the variation and twice a bar in drop 3, warp on the builds and roll 3, mosaic on the other rolls.
- **The camera**: hard cuts on the drops; the low camera on the tunnel (32) and drop 2 (84), the crowd camera once
  (116-119, the tunnel overhead), a slow dissolve into the breakdown and a long creep under the dunes.
- **The dosage ledger**: the strobe on two drops (16, 108) and four riser runs (15, 83, 107, 123); beam strobes on two more
  risers (47, 99) and under the last; the blinders three times (16, 108, the last hit at 124); no blackout (the music never
  stops before a drop); every laser mount lit only at drop 3's downbeat.
- **No beam ends in mid-air** (the second watch: "we shouldn't ever have lasers that end before they hit something"). The
  renderer stops a beam where it enters the crowd's box (`beamLength`: 1.65 m tall from 4 m in front of the stage) and
  nothing there is drawn, so a beam that enters it looks cut off; measured through the song, the laser bar's beams ended
  there in almost every drop bar (from the deck a beam under 28 degrees reaches the box 2.5 m out) and near-level fans
  that turned or dipped did too. The sheet now keeps every beam above the heads (the bar's over-crowd climbs at 42
  degrees and its cross-room at 24, it never spins or stares into a camera; the portal-top fans over the heads are lifted
  8 degrees, tilt 82, instead of the over-crowd job; the canopy leaves out its low back pair), held by a test that went red
  on reverting the bar's aim. **The owner's verdict on this: it is not the right fix.** Lasers pointed down at the crowd
  are a good thing; what is wrong is the box, which should show a beam landing on the crowd; that is the rig's work on
  main after the merge, and once it lands this sheet may aim low again. The rig was fixed on 2026-11-09 (beams stop on the
  drawn heads and land as dots, the cores hidden behind the front rows: "Lasers land on the crowd" under What is built).
- **Aimed low again** (2026-11-09, the owner: "Yes, aim it low"): the portal-top fans back on the over-crowd job (in drop
  1's tunnel and drop 2 they come down on the back half of the house), the canopy with its low back pair, and the bar's
  over-crowd at 20 degrees instead of 42 (`scenes/house.json`): its fans skim the front rows, the lowest beams meeting the
  front row's face 2.5 m out (hidden from the house cameras by the rows themselves; the scene's over-crowd point, 9 degrees
  from the deck, would have hidden the whole fan) and the rest running low over the heads. The second watch's calmer motion
  is kept. From the house the bar's beams now rise from behind the front rows instead of being drawn over the crowd down to
  lenses it hides. Measured at bars 109-110: 7.43 and 7.37 ms GPU against main's 7.21 and 7.18 (+0.2 ms: the lower beams,
  their landings and the render options; `spike/bench-house-target-sandstorm-low.json`). Captures: `house-target-sandstorm-low-ss33-480.png`
  (bar 33, drop 1's tunnel, with its `-before` twin from main), `-ss27-480` (the bar's low fan over the front rows) and
  `-ss33-crowd-480` (from inside the crowd).

**Measured** at the busiest stretch (bars 109-110, drop 3's first phrase: 88 cone lights, every laser mount but the FOH
pair with about 290 beams in the haze, the wall's mandala lighting it at 0.12; `SCENE=house TRACK=sandstorm
SHEET=target-sandstorm-house BENCH_T=194.3 BENCH_BARS=109-110 ...`, 4 s rows, the GPU settled at 2580-2730 MHz;
`spike/bench-house-target-sandstorm.json`):

<!-- target-sandstorm-table-start -->
| mode | froxel grid | features | fps | CPU frame avg / p95 (ms) | GPU total avg / p95 (ms) | GPU render | GPU compute |
|---|---|---|---|---|---|---|---|
| froxel | 480x270x160 | all | 104 | 9.65 / 10.80 | **7.41** / 7.90 | 1.03 | 6.37 |
| froxel | 480x270x160 | no-wall-light | 106 | 9.41 / 10.80 | 6.94 / 7.33 | 1.22 | 5.72 |
<!-- target-sandstorm-table-end -->

**7.41 ms of GPU at the finest grid on the show's busiest bars**, against the 11 ms budget, a little under Becoming
Insane's final drop (7.62 ms) with a few more beams (the laser bar's) and fewer cones. The wall's light is 0.47 ms of it.

**Captures** (1440p, the sheet's own camera, in [spike/](spike/) as `target-sandstorm-<name>-480.png`): `intro` (bar 4),
`signature` (8, the burst), `build` (14), `drop1` (16, the strobe and the blinders), `drop1-walk` (17), `book` (26),
`liquid-sky` (30), `tunnel` (33, the low camera), `windmill` (42), `roll1` (46), `night` (50), `booms` (54, every mount on
the low C), `dunes` (60), `signature-dunes` (64), `build2` (82), `drop2` (85, the low camera), `storm` (101), `drop3`
(108), `stare` (112), `crowd` (117), `end` (124), `busiest` (109, the bench frame).

**No reference lanes for this song**: none were fetched (the owner's rule: the Beat Saber lanes are a verifier only).

**Findings for the analysis side**: the beat grid in the riff-only intro (bars read at 99 to 550 bpm) and through the
kick-less breakdown (three-beat bars at about 100 bpm), and the radio edit's splice (a five-beat bar and a 44 ms jump at
61.5-63.7 s) read as two bars of three and two beats; the sections (verse / chorus / inst labels for an instrumental,
most of the song one identity letter C); the kick and hat lanes hearing the breakdown's bass line as a kit at bars 73-77
(ghost hits at velocity 0.02-0.28) where the drum stem is silent; the long sub booms (the song's signature) appear only as
single kick and crash hits and low bass notes, no lane of their own.

**What the two watches taught, for the planner and the next shows** (the owner, 2026-11-08):

1. A song's signature sound gets a gesture of its own, used nowhere else; big booms in a quiet passage are moments, not
   texture.
2. Lasers lit and still for many bars do not do much in an energetic song; but everything moving all the time is too much.
   The middle: one or two laser mounts moving at a time, in turn by phrase, the others lit with their beams stepping.
3. More laser heads, and heads that move, give the show its motion (the laser bar).
4. A beam must never end in mid-air: it ends on something visible or leaves the view. Low lasers at the crowd are wanted;
   the renderer must show them landing. (Done on 2026-11-09: they stop on the drawn heads and land as dots.)
5. The wall can be generated: seeded designs that are new per song and the same per seed, composed by symmetry, a small
   palette and the phrase; frantic ones for the builds; one weave style per song.

## The library's showcase

[cues/library-showcase-house.json](cues/library-showcase-house.json) (2026-11-09) is written by the planner's show library
(`node planner/src/library/cli.ts showcase amaranth`; planner/README.md, "The show library"), not by hand: a reel of the
library's treatments one after another over Amaranth, each section the next treatment not yet shown that may write it:
`?scene=house&sheet=library-showcase-house&track=amaranth`. It carries no `show_version`, so the picker leaves it out. Two
things in the rig came with it: the transport names the section playing after the bar and beat (a section's `label`, the
treatment for a library sheet, else its look's name), and a look's creep that runs to the grid's last bar no longer has
its arrival rounded to beat n + 1 (`arrivalAt`). [src/library.test.ts](src/library.test.ts) binds every library entry on
the house and holds the committed reel to what the library writes; the scene file's `cast` block is the library's role
map (scenes/README.md, "cast").

[cues/library-sweeps-house.json](cues/library-sweeps-house.json) is the library's sweep tour, written the same way
(`node planner/src/library/cli.ts sweeps amaranth`): each of the library's big laser motions over eight bars, landing
its own way on the section's third bar and the other way round on its seventh:
`?scene=house&sheet=library-sweeps-house&track=amaranth`. One control in the rig came with it: `stagger_end` on a
staggered `aim` or `laser` cue (the front ends on the cue's beat instead of starting there), so two fronts can meet on
a downbeat. [cues/library-drops-house.json](cues/library-drops-house.json) is the drop tour
(`node planner/src/library/cli.ts drops amaranth`): the library's five drop identities, eight bars each:
`?scene=house&sheet=library-drops-house&track=amaranth`. [cues/library-develop-house.json](cues/library-develop-house.json)
is the development tour (`node planner/src/library/cli.ts develop`), Children's long passages:
`?scene=house&sheet=library-develop-house&track=children`. [cues/library-beams-house.json](cues/library-beams-house.json)
is the beam tour (`node planner/src/library/cli.ts beams amaranth`; 2026-11-15, for the owner's eye): the beams as
the shows have them, a walk through their eight poses, then the six beam designs, eight bars each, from the wide shot
with everything else taken down: `?scene=house&sheet=library-beams-house&track=amaranth&audio=1`
(`planner/README.md`, "The beams: aims and designs").

## Row patterns and beam sets

2026-11-09, after a second read of the old app (docs/LESSONS-FROM-V1.md): two additions that change what a sheet can
say, both in the table above. **An aim's shape along a row** (`profile`: zig, weave, wave, scatter; `tilt_fan` in a
dome, a ridge or a ripple; `twin` on a focus) replaces the one linear spread a cluster could take, for spots and lasers
alike, in cues, programmes and looks. **A `set` mask** says which beams of a fan are lit, by place in the fan, and steps
selections on a lane. Both are opt-in: a sheet that does not ask for them plays as before (the golden shows hold).
[cues/showcase-patterns-house.json](cues/showcase-patterns-house.json) is the proof for the eye, one control a section
over Amaranth's bars 34-65, the transport naming each: `?scene=house&sheet=showcase-patterns-house&track=amaranth`.
The show library uses both (planner/README.md, "The rig's row patterns and beam sets are in the library"). Two
things learned writing the proof: a spot zoomed under about 6 degrees is
thinner than the haze grid resolves and all but vanishes, and a focus point behind a hanging head crosses its pan seam
(above).

## Render quality

The owner, watching Children's breakdown (2026-11-08): "there are some places where we could improve the graphics
effects on the haze/bloom/etc. is there any post processing we can do that will help, since currently we're getting
around 100fps, we should have some room." The frame was bar 107 beat 4 (216.7 s), the wide camera, the high truss's
beams: the near-vertical beam's glow stopping on a hard line about 2 m above its lens, the diagonal's glow narrowing in
steps. 2026-11-09:

**The steps, diagnosed.** The three suspects logged on the Children branch were measured on that frame and ruled out:
the per-tile laser cull (`?lasercull=0` lists every beam in every tile: the frame is byte-identical), the near slices and
the grid's 2 m near plane (`__rig.fogRange({ near: 0.5 })`: at most 3/255 anywhere; on a lens stare, Becoming Insane bar
100 with a beam 0.23 m from the lens, a slightly fuller glow at the frame's edge and no step either way). The cause is the
structured haze: its density is `sigma * max(1 + 4 * amount * noise, 0)`, so at the shows' amount (0.65-0.7) the haze is
clear air wherever the drifting noise dips below about -0.36, and a laser crossing such a void loses its glow on the
void's edge (`render-ch107-glow-only-480.png`, the glow alone; `render-ch107-glow-only-uniform-480.png`, the same in
uniform haze, smooth to the lens).

**The options** (`src/render.ts`). Built off by default and shown to the owner one by one; the owner's pick the same day:
**"Yes, all five"**, with Neutral as the tone map. They are the defaults now. `?post=off` brings back the signed-off look
(the default scene's four reference frames with it are byte-identical to main's), and each option has its own switch
over either look: `tone=aces|agx|neutral`, `dither=0|1`, `bloom=stock|soft`, `lineaa=0|1`, `softhaze=0|1` (so
`?post=off&softhaze=1` is the old look with the soft structure only). `__rig.render({ tone, dither, bloom, lineAA,
softHaze })` switches them live; the bench's `all` row is the new default, `post-off` the old look, and `post-agx`,
`post-neutral`, `post-dither`, `post-bloom-soft`, `post-lineaa`, `post-softhaze` the old look with one option on.
(A sixth joined them on 2026-11-20, `hazesmooth=0|1`, `hazeSmooth`, `post-hazesmooth`: "Smoother beam edges in the
haze" above.)

- **Soft haze structure** (`softhaze`): the noise through a lognormal, `exp(k n - k² var / 2)` with k = 2.7 x amount: the
  same clumps (x2.1 at +0.4), voids that keep about half the haze, smooth everywhere, the mean kept. The owner's frame's
  glows run unbroken to their lenses (`render-ch107-stock-480.png` / `render-ch107-softhaze-480.png`).
- **Tone map** (`tone`): ACES (signed off) pushes saturated laser colours toward white; AgX greys them and lifts the
  blacks; Khronos PBR Neutral keeps the hue and the saturation (Sk8er Boi's hot pink chorus is the plainest case).
- **Soft bloom** (`bloom=soft`): three's bloom at threshold 0.35 with a 0.8 knee and radius 1.0, against the stock 0.9
  with a 0.01 knee and radius 0.6, which blooms only what clips: a halo on the lasers and the brightest haze.
- **Dither** (`dither`): a triangular one-LSB dither before the 8-bit output, and each pixel's lookup into the haze grid
  jittered by up to half a slice: the contour rings in dark haze (Someone Like You's verses) go.
- **Thin-line AA** (`lineaa`): a laser core's quad at least 6 px wide wherever it is, its brightness scaled to keep the
  energy, so a far beam is a steady line about two pixels across; beams nearer than about 35 m from the wide camera
  are unchanged. It shows most in motion.

All five together (`post-all`) cost about 0.1 ms: Becoming Insane's reference bars 238-239 at 7.53 and 7.51 ms GPU
against 7.40 and 7.44 with all off (480 grid, 2730-2745 MHz; each option alone is within the rows' 0.2 ms spread;
`spike/bench-house-render-options.json`). Re-benched as the default: 7.44 and 7.51 ms against 7.48 and
7.49 for `post-off` (`spike/bench-house-render-defaults.json`): no measurable cost. Captures: `render-options-compare.png` (each option beside the stock look, on
the frame that shows it), `render-ch-drop-stock-480.png` / `render-ch-drop-all-480.png` and
`render-sk-chorus-stock-480.png` / `render-sk-chorus-all-480.png` (all five on).

**Not built: temporal haze.** Reprojecting and accumulating the haze grid over frames is the costed option's biggest
change (0.3-0.5 ms, a second 480 x 270 x 160 volume, a history reset on cuts). It would buy less here than usual, because
the scatter pass already integrates each beam analytically over each slab (no depth sampling noise to average away), and
it risks trails behind the fast laser sweeps. What it would fix is the columns' staircase along a hard beam edge (the beam
class's narrow shafts show a zipper): a lateral jitter of the lookup alone removes the zipper but leaves a fixed grain
(`__rig.ditherXY(1)`, tried and left off); averaging that jitter over frames would remove both. **The owner's call
(2026-11-09): not now.** The look was judged "quite good" without it; revisit only if the beam-edge zipper bothers the
owner on a watch. (2026-11-20: the zipper went by another road, with no frame kept: the picture reads the grid through a
smooth curve, "Smoother beam edges in the haze" above. The grain's question is gone with it, the lateral jitter still off.)

## The look

1440p captures in [spike/](spike/), the default scene playing `cues/one-heavy.json`. Refreshed 2026-11-09 from the code
of the day (the crowd landings and the render options on, the defaults since then), on the owner's word ("Refresh them":
the ones before were from 2026-11-07 and no longer matched main's own output), and they reproduce byte for byte:
`SHOTS_ONLY=1 SHEET=one-heavy npm run bench` regenerates them (with `RIG_URL=http://localhost:<port>` from a worktree),
which is the command for a byte-identity check against them (the bench's default sheet is now the planner's, which
they are not). The show as built, every feature on:

- `bar130-froxel-480.png` — wide shot, bar 130: truss straight down in red with the fan pumping, deck
  beams rising over the house toward the camera, floor lane crossing in blue, washes on the floor; the haze
  structure drifting through the beams (the lasers are dark until bar 133).
- `bar130-froxel-240.png` — the same frame on the coarse grid, for comparison (visibly blockier).
- `bar131-froxel-480.png` — towers in white crossing the stage on sixteenth pumps.
- `bar133-froxel-480.png` — just after the cut to the low camera: lasers in, mid lane sweeping down.
- `bar134-froxel-480.png` — the busiest frame: high lane cyan, FOH in, haze up to 0.05/m, every laser
  position open at spread 36.
- `bar135-froxel-480.png` — everything open wide for the loop end.
- `bar135-sweep-froxel-480.png` — mid-move, half a bar earlier: the deck and high lanes tilting toward
  the camera (the case that used to bead).

The post-decision features, each with its "off" twin on the same frame:

- `bar133-lasers-in-haze-480.png` / `bar133-lasers-core-only-480.png` — the laser entry at bar 133 from
  the wide camera, with and without the laser cylinders in the froxel pass: the glow around each core, the
  green upstage fans colouring the haze toward the camera, the red/white floor Vs, the cyan overhead fans
  converging on the stage, the side pair crossing the house.
- `bar134-structured-haze-480.png` / `bar134-uniform-haze-480.png` — bar 134 with the structure at 0.7
  and at 0: the spot beams go patchy where the drifting field thickens and thins the haze (photo 7's cloudy
  haze); the uniform twin is the signed-off haze.
- `bar134-crowd-480.png`, `bar133-crowd-480.png` — the crowd camera at bars 134 and 133: inside the
  lattice, the overhead cyan fans crossing above, the side pair passing low beside the camera, the floor Vs
  and upstage fans ahead, the house truss's legs at the sides.
- `bar130-cones.png`, `bar134-cones.png` — the cone-mesh fallback on the same frames.
- `bar134-none.png` — no volumetrics (what the beams look like without haze: lenses, cores and floor hits
  only).

The club scene (`scenes/club.json`, its sheet `cues/one-heavy-club.json`), to show the scene format placing
fixtures anywhere:

- `club-bar134-froxel-480.png` — the wide shot at bar 134: the LED triangle upstage, the apron-floor laser pair's
  red/white Vs crossing above the deck, the side-wall pair's cyan/violet/blue beams crossing low over the room,
  the portal truss in red.
- `club-bar130-froxel-480.png`, `club-bar134-crowd-480.png` — bar 130 from the wide camera and bar 134 from the
  club's crowd preset.

Known rendering limits of the spike, all fixable in the real renderer:

- Beam edges are one to two froxel columns soft (about 5-10 px at 1440p on the 480 grid): crisper than
  the first round of captures, which band-limited every cone to the slab thickness, but not razor-edged.
  The slice ribbing of that first round (beams toward the camera breaking into stacked discs, visible on
  the towers and deck lanes) is gone: the scatter pass now integrates each cone over the slab's depth.
  On the coarse grids (160, 240) the wider columns show as a faint staircase along beam edges.
- The laser glow in the haze is two columns wide by construction (10 px on the 480 grid, 15 px on the 320):
  a thin beam's glow is a halo of grid width around the sharp core, not the beam's own width, and a beam
  thicker than two columns (about 20 cm at the stage on the 480 grid) is the first to be resolved as a tube.
  A beam passing within a few metres of the camera is wider than the near slices are thin and shows a soft
  staircase along its edge.
- Only the floor, the LED wall and the crowd's box occlude the fog (analytically); the trusses and heads cast no
  shadows in the haze. The emitter pass (lasers, cone fallback) is depth-tested against the stage only in a scene
  with a crowd (`FxOcclusion`, the laser cores, sheets and landing dots; the cone fallback never). The
  emitter's own extinction and the laser cylinders' extinction use the uniform density, not the structured
  one (the structure is in the stored density and the integration only).
- The culled scatter pass dispatches one workgroup per tile per slice, so a grid of 320 slices or 640 columns (or more)
  exceeds WebGPU's 65,535 workgroups per dimension and does not run (`dispatchWorkgroups`: "Value is not of type
  'unsigned long'"; found 2026-11-09 trying finer grids for the render pass). The 480 x 270 x 160 grid and everything
  coarser are inside the limit; a finer grid would need the dispatch split across two dimensions.
- A tile lists at most 63 beams (31 before the house rig); a 64th beam crossing the same 8x8 columns is
  dropped from the haze (the core still draws). A diagonal beam touches about 3% of the tiles.
- Haze extinction is physical: at 0.05/m the far stage is dimmed to ~20%. The slider is there for taste.
- The washes light the floor with the same cone model as the spots (no area-light softness), the LED wall
  does not light the haze, bloom is three's bloom with a soft knee by default since 2026-11-09 ("Render quality"), and of the look references' scenic pieces only the
  crowd and flat printed covers are built (no lit truss pyramids).
- The house's side walls and roof are not drawn and not occluders: a beam that would hit a side wall glows
  on into the dark past x = +-24 (an occluder box for the room would be the fix). The haze's crowd occluder is a box at
  the mesh's mean height; a beam stops on the drawn lumps (since 2026-11-09), so its glow may end up to 0.22 m short of
  a beam that lands in a dip.

## Verdict

**Acceptance (performance): passed.** All 49 heads' beam volumes through haze, plus 8 washes, render at
1440p with the froxel pass costing 2.0-5.0 ms of GPU time per frame at the two finest grids, against a
16.7 ms budget, with per-class slew and beat-sacred arrivals running on the real beat grid of One, bloom,
and the creep + cut camera. The cheaper cone fallback was built and measured (0.6 ms) but is not needed for
performance; it stays as the sharper-beam alternative if the owner prefers its look. The post-decision
features (table above) kept the finest grid under the 8 ms the extension was given; with the per-tile cone
cull the finest grid is 3.4 ms with everything lit and 3.9 ms at the house rig's 96 cones, against the
rig design's budget of about 11 ms, and the gather no longer scales with the rig's size but with the lights
that reach each tile. The house rig itself, laid out (`scenes/house.json`: 96 cone lights and 280 laser
beams lit), is 5.5 ms at the finest grid and 3.0 ms at the 320 grid.

**Acceptance (look): the owner's call.** The froxel haze was signed off ("froxel wins" after the beading
fix); the stage layout, the laser positions and the strength of the haze structure are placeholders for
the Phase 2 rig and are the owner's to judge from the captures and by running it.

**If the look fails here, the Godot 4 fallback (spike B) would need:** the same rig built as nodes
(SpotLight3D per head with `light_volumetric_fog_energy`, a WorldEnvironment with volumetric fog enabled
and glow on), a GDScript player reading this exact cue sheet JSON and the extracted grid (the cue engine in
`src/cues.ts` ports line for line: tracks, arrival-with-slew, pulses), and the Godot MCP for Claude to work
the editor. Godot's froxel fog is the same technique as this spike's (a frustum grid with temporal
reprojection), so the beam softness would be similar; its advantages would be the built-in fog shadows from
geometry and the temporal filter, its costs the GDScript executor and a second toolchain.

## Layout

```
rig/
  scenes/README.md         the scene file schema (units, pieces, clusters, jobs), the binding contract, the house section
  scenes/house.json        the house rig of docs/RIG-DESIGN.md (96 heads, 25 lasers, the crowd, scenic covers)
  scenes/default.json      the spike's rig as data; scenes/showcase.json the tour's; scenes/club.json a small room with an LED triangle
  cues/one-heavy.json      the hand-written cue sheet (bars 127-135 of One, numbered as in the pilot's medium map); ?sheet=one-heavy
  cues/one-heavy-house.json the same bars on the house rig, written against clusters and jobs (everything lit from bar 134)
  cues/showcase-house.json the house tour: every cluster and laser mount in turn, then the four reference looks
  cues/showcase-amaranth-house.json 30 s of Amaranth (bars 34-49, keyed to maps/amaranth.json) on the house: every action, three
                           lighting schemes, per-beat sweeps and a crossing; ?sheet=showcase-amaranth-house&track=amaranth
  cues/showcase-language-house.json the same bars as looks, programmes and sections with every control of the show language
                           (rings, masks, spins, the liquid sky, shapes, strobes, blinders, focus, colour chases, the wall's programmes)
  cues/target-sk8er-boi-house.json the first hand-written target show: Sk8er Boi whole, nine looks, forty-odd programmes,
                           sixteen sections, a shot list and the dosage ledger (docs/SHOW-LANGUAGE.md section 8 step 3);
                           target-someone-like-you, target-becoming-insane, target-losing-my-religion and
                           target-sandstorm likewise (Sandstorm on its own grid)
  cues/showcase-wall-house.json the wall's second set in turn; cues/showcase-wall-generative-house.json the generative set
                           and the frantic pair on Sandstorm
  cues/showcase.json       the showcase scene's tour; cues/one-heavy-club.json the sheet re-addressed to the club
  (../maps/<slug>.cues.json the planner's sheets, the default show: served with the map by the dev server, never bundled)
  scripts/extract-grid.mjs song map -> src/data/one.grid.json (the bars around 4:21-4:40, kick/snare events)
                           the committed fixture is from the pilot map (commit 771b608) and stays for the
                           hand-written sheets, which are keyed to it; the planner's sheets use the map's grid
  scripts/bench.mjs        headless measurement + screenshots -> spike/bench.json, spike/*.png (TRACK / SHEET / BENCH_T)
  scripts/loadtime.mjs     what a song's load costs the player's page: picks songs in the player, headless, and times the
                           wait, every block of the page's thread, every stretch the window stood still (SONGS / TRACE / CPU)
  scripts/export.mjs       a generated show to an MP4 with its audio, offline (the page's ?export=1), H.264 and/or an AV1 copy;
                           export-settings.ts its settings by name (1440p60 ... 1080p30, h264 / h264+av1 / av1); export-check.mjs its checks
  scripts/probe.mjs        diagnostic: which lights reach a point along a screen ray
  scripts/pixdiff.mjs      max/mean pixel difference between two captures (the cone cull's proof)
  src/rig.ts               the rig's types and containers (clusters, pairs, heads, the role map), mount frames, slew classes,
                           job aims, selector resolution (group > role > cluster > class)
  src/scene-loader.ts      scene file validation (errors name the cluster and field, the role map checked) and installation
  src/cues.ts              beat grid (from a map or the pilot fixture; lead-in bars before a map's first beat), tracks, binding against the scene (roles hold with a
                           warning), show builder (accent, texture, preset, the toward creep, the show language's actions: laser
                           formations and masks, shapes, strobes, chases, colour chases, the blinder's camera tracking, the wall's
                           programmes and light), per-pair evaluation
  src/patterns.ts          chase orders over a row and along a fan, seeded shuffles, shape waveforms and peak speeds, the fan's
                           formation geometry (ring, roll, ripple)
  src/looks.ts             looks, programmes and sections expanded into flat cues with the growth rules
  src/wall.ts              the LED wall's programmes (title, eq, waveform, geometric, kick, mask, roll; the second set: drums,
                           ripples, ridge, rain, chords, tunnel, stars, aurora, scope; the generative set: kaleido, weave,
                           spiro; the frantic pair: warp, mosaic) drawn into the LED texture, the wave decoder
  src/*.test.ts            npm test: default.json against the old literals, the loader's errors, the club and the house (with the
                           strobe and blinder classes, the focus points), the show language's actions and gates, the looks'
                           expansion, the three house sheets against src/data/house-sheets.golden.json (the pre-language code),
                           the cue engine against src/data/one-heavy.golden.json (the show as the literals made it),
                           the house sheets bound and everything lit at the bench time; planner-binding.test.ts: the
                           planner's sheet for One on the house through the role map, the map grid, the planner's actions
                           crowd.test.ts: the beams' stop on the drawn crowd, the landings, no beam in mid-air in any target show
                           render.test.ts: the render options' defaults and switches, the soft haze's map, the line AA's floor
                           shows.test.ts: the show picker's list (the tours under their own heading; the current version only, the skipped reasons, the six
                           target shows stamped)
  src/shows.ts             the show picker's list and SHOW_VERSION (which hand-written shows are ready to play)
  src/lights.ts            the shared light buffer (cones, with the stress copies), the laser beam buffer (cylinders), the
                           laser landings on the crowd (HitBuffer), the cone test
  src/volumetrics.ts       froxel fog: per-tile cull (lasers + cones), scatter (cones + lasers + structure), integrate, composite
  src/render.ts            the render-quality options (Neutral tone map, dither, soft bloom, line AA, soft haze), on by default
  src/beams.ts             cone fallback, the laser fans' cores, the landing dots (CrowdHits) and the fx pass's occlusion
                           (FxOcclusion)
  src/scene.ts             stage geometry, heads, floor / crowd / panel lighting, LED wall, the crowd mesh
  src/overlay.ts           frame-time stats and the bench
  src/export.ts            the export's clock (frame k at start + k/fps), its frame loop and the WebCodecs encoder; export.test.ts
  src/main.ts              renderer, post pipeline, transport (with the show picker), UI, feature switches (laser haze, structure, cull, stress)
  spike/                   1440p captures, bench.json, bench-<scene>.json, bench-house-planner.json (the planner's show),
                           bench-house-language.json and the language-* captures (the show language's proof),
                           bench-house-target-<song>.json and the target-<song>-* captures (the target shows: sk8er-boi,
                           someone-like-you, becoming-insane, losing-my-religion, children)
```
