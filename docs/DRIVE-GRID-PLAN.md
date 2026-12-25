# The night drive's city grid

**Done, 2026-12-18:** G1 to G5 built and committed (G4 closed as measured), and wrapped up at the owner's word: *"lets go ahead and wrap up everything in the grid plan"*. What was left for later is in section 17.

Planned with the owner, 2026-12-18 (their answers in section 9), before a new session builds it. It follows the world pass's phase 5 (docs/DRIVE-WORLD-PLAN.md) and comes before phase 6 (windows and signs), so that the signs, the windows and the life to come go onto a real city.

## 1. What the owner asked for

- *"i'm wondering if we want to crank the city building up to 11 and generate a fully functional city grid to drive through? we have a lot of room left on our visual fidelity to stay above 60 fps."*
- *"the freeway is still the spine that the car, and therefore music, follows. building the full city grid would make sure that everything always looks good in every direction, things like off ramps connect, and all that. and... taking up to 2 seconds to generate the scene seems fine to me."*
- *"the main path should still follow the curve like the highway, i just mean building an actual city layout around it, not just a facsimile"*
- On the cameras: *"the top down view is definitely the worst looking view, because we can't see hardly any of the city, which is starting to look pretty good"*

So the road stays as it is: its curve, its heights, its sections and districts, all set by the song. What changes is everything around it. Today the city is a corridor laid along the road:
- a front row of buildings 12 to 30 m out;
- a second row 48 to 78 m out;
- boxes on the skyline 150 to 630 m out;
- a floor painted with cross streets to 260 m;
- the open land's grid past that.

Looking down a cross street, or from above, shows that it stops.

## 2. The numbers it has to fit

- **The routes.** 11 to 18 km a song, 13 on average. Of that, highway 32 %, downtown 21 %, outskirts 16 %, the ramps 10 %, the strip 10 %, the waterfront 7 % and tunnels 3 %.
- **The bends.** The tightest bend has a radius of about 320 m.
- **Overlap.** The road never comes within 1.3 km of itself further along, so the city round one stretch never meets the city round another.
- **The road's height.** The highway runs at 22 m and downtown at 8 to 12 m, so streets pass under both. The waterfront's causeway is at 5 m and the outskirts' embankment at 2.5 m. The strip is at grade: there the road is the city's main street.
- **Today's city (Sandstorm).**
  - 1,151 kit buildings, made of 415,000 pieces.
  - About 700 boxes and 650 signs.
  - All of it built at load, in 650 ms.
- **The frame.** About 6 ms a frame at 1440p, against 16.
- **The haze.** It hides almost everything past about 500 m.
- **The scale of a full grid.** One out to the haze would hold some 30 to 60 times today's buildings, so it can't all be built in full at load.

## 3. The layout

- **A grid laid along the road.** Streets run parallel to the road at set distances out, and cross streets run square to it. This is how a city is laid out along a river's bend.
  - Along the road the buildings keep a clean street wall facing it.
  - Each cross street opens straight down as the car passes it: the view a real city gives that a corridor can't.
  - It fits the road's own frame, which the clearance, the lots, the props and the water already use.
  - The other shape, a straight grid the road cuts across at angles (as Los Angeles' freeways do), gives jagged frontage and triangle lots along the road. It could be one district's version later.
- **The streets, by size:**
  - **The freeway:** the spine, untouched.
  - **The frontage street:** right beside the road (under the deck where it's raised; on the strip the road itself is the main street, the cross streets meeting it at grade with signals).
  - **Avenues:** four lanes, a median with palms or lamps, wide pavements. Every third or fourth cross street is one, and so is the first parallel street behind the front blocks.
  - **Local streets:** two lanes.
  - **Alleys:** inside the bigger blocks.
- **Blocks, by district** (to tune on the map; along the road by out from it):

  | District | Block size | What fills it |
  |---|---|---|
  | downtown | 70–90 m by 60–80 m | towers, a core of the tallest near its middle |
  | strip | 45–60 m by 40–50 m | small, dense, low, signs everywhere |
  | waterfront | 80–110 m by 60 m | warehouses and lofts, cut by the water, a promenade along it |
  | ramps and highway | 100–160 m by 80–120 m | warehouses, depots, parking structures, yards |
  | outskirts | no grid (question 2) | open land: yards, farms, the pylons, the refinery |

- **Where the cross streets fall.**
  - On the street they keep today's rhythm: a crossroads at each downbeat's lamp, about one a bar.
  - On the highway, which has no crossroads, they fall every 100 to 160 m.
- **On a bend:**
  - On the inside the cross streets converge, so one ends at a parallel street when two come within 40 m of each other.
  - On the outside they fan out, so a new one starts from a parallel street when two are more than 140 m apart.
  - The inside of a bend stops at 0.7 of its radius; a park, a plaza or a rail yard fills the wedge.
- **How far out.** About 800 m each side, past the haze, for the high shots (the owner: *"lets try farther and see if it looks and runs okay"*). It's one setting, GRID_REACH; if 800 m doesn't look or run right, the fallback is about 450 m, to the haze. The skyline's boxes stand past it, as today.
- **Where districts meet.** The grid changes at an avenue. Now and then the seam is something else instead: a park strip, a rail line on an embankment, or a canal. A tunnel's block becomes a solid block of the grid.
- **Not graph paper:**
  - now and then a diagonal avenue cuts across the blocks, leaving triangle blocks and a plaza where it meets the others;
  - a skipped street makes a superblock (a park, a campus, the stadium);
  - a block offset leaves T-junctions;
  - a street can end at a building, so the view down it stops on something.
- **What joins it:**
  - The exits' streets become streets of the grid: a ramp lands on a parallel street or turns into a cross street.
  - The crossing decks over the road carry avenues.
  - The landmarks take whole blocks (the supertall, the stadium).
  - The water cuts the blocks at the promenade, with streets along the river's banks.
  - Today's open lots become lots inside the blocks.
  - The props (signals, furniture, lamps) follow the streets.

## 4. Blocks into buildings

- **Lots.** Each block's edges are split into lots facing their streets: buildings to the pavement, a courtyard or an alley behind. Corners are their own lots: a corner building, a tower on a podium, a diner, a gas station.
- **Styles.** The kit's eight styles go by district, as now, and by distance out. Downtown is tallest near the road and at its core, lower and plainer farther out; the landmarks are the exceptions.
- **Recipes.** Every building is planned as a small recipe: its style, footprint, floors, top and seed. It's only built from kit pieces when the camera comes near.
- **Special blocks:** parks (paths, palms, a fountain), plazas, parking structures, open lots, construction sites, and a few new kinds (a school, a church, a market hall) with their own pieces.

## 5. The streets drawn

- **Streets as geometry,** as the exits' streets are now: a ribbon per stretch of street and a patch at each crossing. The kerbs are lit like the road's edges, with pavements beside them.
- **Markings in a shader** from each street's own coordinates: lanes, crossings with phase 5's variety, stop lines, arrows.
- **The blocks' ground** is plain paving. The floor's painted cross streets retire.
- **Along every street:** lamps (on alternating sides, warm or in the section's colours), signals at the avenues' crossings, and furniture where people would be.

## 6. Drawing it fast

- **Planned whole at load:** the streets, blocks, lots and recipes. This part is pure, seeded and tested, and should take a few hundred milliseconds.
- **Drawn by distance,** as the kit is now:
  - full kit pieces within about 250 m;
  - their flat versions to about 700 m;
  - past that, each building a box whose shader paints its windows and colours from the recipe, instanced and cheap.
- **Built ahead of the car, not all at load:**
  - At load, the stretch within about 1.5 km of the start (or of a seek), inside the owner's 2 s. The grid reaching 800 m out makes this bigger than it would be at 450 m.
  - The rest a stretch at a time in the gaps between frames, about 2 ms a frame.
  - Stretches about 1.5 km behind are dropped again.
  - Out past the haze, only the boxes: the kit's rings are by distance from the camera, so the far half of the grid costs boxes, not pieces.
- **What to watch is draws, not triangles** (phase 4's lesson): one draw per piece kind per stretch. More buildings in a stretch add instances, not draws.
- **The budget:** the grid should land at about 9 ms a frame or less at 1440p, leaving room for phases 6 to 8 and the music pass.

## 7. The cameras

- **The aerial.** The top-down shot hides the city, so it gets lifted and tilted: high and well behind, looking ahead and about 35 to 45 degrees down. The car is small in the lower third, and the grid's streets and towers fill the picture.
- **A new shot: the vista.** Looking down a cross street as the car crosses it, the view the grid exists to give.

## 8. The phases

| Phase | What | Checked by |
|---|---|---|
| G1 | The layout: the planner (streets, blocks, lots, what joins it) and a map page, drive-map.html, that draws a song's city from above in 2D | the map for every song; tests: no block over the road, the water or another block, every lot on a street, every exit joined. **Built 2026-12-18: section 10** |
| G2 | The streets drawn: their geometry, markings, lamps and signals; the floor down to the blocks' paving | captures down the cross streets, from the shots, and from above. **Built 2026-12-18: section 13** |
| G3 | The blocks filled: lots into buildings by recipe, styles by district and distance, corners, special blocks | captures; the kit gallery. **Built 2026-12-18: section 14** |
| G4 | Building ahead and dropping behind; the rings; a seek's first picture; GRID_REACH settled (800 m, or back to 450) | the bench (steady pace), load time, a watch. **Closed 2026-12-18 as measured: section 16** |
| G5 | The cameras: the tilted aerial, the vista | captures and a watch. **Built 2026-12-18: section 15** |

Then phase 6 (windows and signs, on the grid's buildings), phase 7 (life: traffic on the streets, people), phase 8 (lighting), and the music pass.

## 9. Decided with the owner (2026-12-18)

1. **The grid's shape:** laid along the road, bending with it.
2. **The outskirts:** no grid. Open land as now: yards, farms, the pylons, the refinery.
3. **How far out:** farther than the haze, about 800 m, *"lets try farther and see if it looks and runs okay"*, with 450 m to fall back on (section 3, phase G4).
4. **The top-down shot:** replaced by the tilted high shot (section 7).

## 10. What G1 built (2026-12-18)

Nothing is drawn in 3D yet: the planner is plain data, and the map page draws it from above.

- **The files.**
  - `rig/src/drive/grid-plan.ts`: the planner. `planWorld(route)` plans what the grid joins (crossings, exits, landmarks, water, the port), the way buildCity does; `planGrid(route, world, reach)` plans the streets, blocks and lots. Pure and seeded.
  - `rig/src/drive/grid-plan.test.ts`: its tests, on every song in `maps/`.
  - `rig/drive-map.html` and `rig/src/drive/drive-map.ts`: the map page, on the pages menu as "City map". Drag to pan, wheel to zoom, F to fit, L for the lots, K for the limits, a click for a block's details, S to capture, H to hide the chrome. In the address: `?track=<slug>`, `&seed=`, `&reach=450`, `&limits=1`, `&s=<m>&zoom=<px a metre>`.
  - `rig/scripts/shot-map.mjs`: the map's captures, against the test server (`AT=<name>:<s or fit>:<zoom>,...`).
  - `route.ts` gained `headingAt`, `turnAt` and `frameOf`, which takes a point in the world back to the road's frame.
  - `freeway-plan.ts`: each exit's street now turns square across the road at its own place, and records it as `Exit.cross`, so that it is the grid's cross street there. On a bend that turns an exit's street by up to about 10 degrees from before.
- **The layout, as section 3 has it.**
  - The sections run together into **runs**, one per kind of grid: downtown, the strip, the waterfront, and the highway with its ramps. A tunnel takes the grid either side of it; the outskirts have none.
  - Each side of a run is laid in **bands** out from the road. The front band faces the road itself (the frontage street on the highway, 21 m out). The first parallel street is an avenue, then every fourth; the rest are local.
  - The **cross streets** fall at the downbeats' lamps on the street districts, and every 100 to 160 m on the highway. A run's ends are avenues. A seam between two runs sits at a downbeat within 30 m, and one in four is a park strip, a rail line or a canal (never beside the strip).
  - **On a bend**, each band has its own cross streets. On the inside one ends where two come within the district's least (downtown 40 m, the strip 30, the waterfront 44, the highway 55). On the outside one starts where two are farther apart than its most (downtown 140 m, the strip 95, the waterfront 170, the highway 245).
  - **How far out a side goes:**
    - the reach, `GRID_REACH` = 800 m (`GRID_REACH_FALLBACK` = 450);
    - a bend's inside, 0.7 of its radius; the blocks past it are the bend's wedge (a park, a plaza or a rail yard, run together along their band);
    - where two stretches of the road come within reach of each other, the line halfway between them, less 14 m.
  - **Not graph paper:**
    - diagonal avenues, each straight in the world: one along every turned crossing deck, and now and then one seeded in a long run, 34 to 54 degrees from square. The blocks are cut along them, and a piece too small is a plaza;
    - superblocks of 2 or 4 blocks (parks, campuses, markets, yards);
    - band offsets, which leave T-junctions;
    - vista lots, where a cross street ends at a parallel street and the view down it stops on a building.
- **What joins it.**
  - **The exits:** every exit whose street turns into a run (not in a tunnel) runs on as that run's cross street. A seam within 70 m moves to it.
  - **The decks:** the square crossing decks carry avenues and the turned ones carry diagonals.
  - **The landmarks:** the tower and the stadium each take whole blocks, merged with the streets between them.
  - **The water:** the bay cuts its blocks back to a bank street, and the river has a street along each bank. The bridge's blocks within 135 m of the road are riverside parks, and the shore's port takes its blocks.
  - **A tunnel:** one solid block across the road, out to its front blocks' far edge.
- **The lots.**
  - Corner lots wherever two streets meet at a fair angle. The frontage between them is in the district's lot widths, the wider streets first.
  - On a curved street, no lot's front strays more than 1.2 m from the curve.
  - An alley runs through each block big enough to hold two full lots across it. Lots under an exit's ramp are left out, and a built block left with no lots becomes "infield".
- **The numbers.** All 13 songs at 800 m. The times are under the tests' half-CPU cap; in the map page Sandstorm plans in about 130 ms.

  | Song | km | Blocks | Lots | Streets | Planned in (ms) | Exits joined |
  |---|---|---|---|---|---|---|
  | Sandstorm | 12.9 | 1,330 | 6,664 | 518 | 78 + 13 its world | 8 of 9 |
  | Children | 18.4 | 1,598 | 7,627 | 597 | 141 + 15 | 2 of 3 |
  | Blackstar | 14.1 | 2,273 | 14,214 | 671 | 179 + 12 | 6 of 7 |
  | One | 19.2 | 4,456 | 29,470 | 1,008 | 215 + 9 | 7 of 7 |
  | Becoming Insane | 26.1 | 3,082 | 15,903 | 1,210 | 451 + 49 | 10 of 11 |
  | Vagrant Story (opening) | 3.6 | 203 | 929 | 87 | 10 + 1 | 1 of 2 |

  Every song plans in under half a second, well inside the owner's 2 s; the longest song is the slowest. The exits not joined leave into the outskirts or past the city's end, where there is no grid.
- **The tests** (`grid-plan.test.ts`, on every song):
  - planned within 2 s, and each song's time printed;
  - the same plan for the same song;
  - no block over the road (a tunnel's own block aside), over the water, or over another block;
  - every lot inside its block, its front at its street's pavement, and clear of the other lots;
  - every exit whose street turns into a run joined to it and running along it;
  - nothing in the outskirts;
  - nothing past the reach, at 800 m and at 450 m;
  - no block but a landmark's on a landmark's lot.
- **Open, for G2 and after.**
  1. **The exits' ramps** pass over the highway's front blocks. The lots under them are left out, but the blocks stay.
  2. **Where the bay tapers out** beside the road, the blocks it reaches into go, and the shore's ground shows there.
  3. **The planning time** grows with the song: Becoming Insane's 26 km takes about half a second. G4 should plan the whole grid once at load and build from that plan, not plan again on a seek.
  4. **A river on a bend** takes the bend's shape. Its course is the road's frame: lines out square to the road, which spread apart on a bend's outside and close in on its inside. On the outside it fans out (Amaranth's, 330 m wide at the road, is about 1 km wide 1.5 km out). On the inside it narrows and stops at 0.7 of the bend's radius, where those lines fold, as the blocks do there. A river of one width with a straight course of its own would need its banks planned as lines in the world, and the blocks cut along them as along the halfway streets. *Done: section 12.*

## 11. The seam and the rivers (2026-12-18, after G1)

The owner, on G1's maps: *"commit it, then fix the sawtooth and widen the rivers, and the mix looks fine for now, i'm not sure i can determine that until we see it in action."*

- **The halfway street.** Where two stretches of the road come within reach of each other (or the two arms of a broad bend), an avenue now runs on the line halfway between them, and each city is cut along it, not band by band.
  - `cityReach` gives the halfway line itself (`mid`) and the city's edge 14 m short of it (`lim`), measured square to the line, not along the road's normal: where the line runs at a slant to the normal, the edge stands farther back along the normal.
  - The earlier of the two places lays the street; the later one's line is laid only where the earlier's is not, and runs on to meet it. Where three stretches meet, the lines join at a junction, and a piece with fewer than two points of its own is not laid.
  - The blocks are cut along the curve of the edge (as the diagonals are), the cut traced through points on it and thinned to within 0.5 m. A block left too shallow is dropped, and one left at under 0.4 of its band's depth becomes a wedge. The streets run on to the halfway street's middle, their ends found between the 4 m steps. The landmarks' and superblocks' merged blocks are cut the same way.
  - Not at a tight bend's centre: there the halfway line shrinks to a point that every place round the bend shares, with no street to meet. Where the halfway line moves less than a quarter of a metre for each metre of road, there is no halfway street.
- **Round a tight bend's centre**, three more fixes the new tests forced:
  - a block's side beside a cross street bends with it, traced through points square to the street at each distance out, where the road turns hard (a straight side strayed onto the street near the bend's centre); where the street's side folds back past the centre, the block's corner stops short of the fold;
  - where two cross streets run together towards the centre, the lesser (the shorter of two alike) ends where their carriageways meet;
  - a wedge is cut back from any street through it, to that street's pavement, or goes.
- **A tunnel's block** now also clears any street along under it (a bank street was running 8 m into one).
- **A lot** is laid only where its street runs in front of it.
- **The rivers** run out to 1,500 m (`RIVER_MOST` in ground.ts, was 600): past the grid's 800 m and the water's draw distance of 1,400 m, so from the bridge the river goes off into the haze. Two faults kept them short:
  - the far edge is smoothed over 60 m, and a bay beside the river (the waterfront's, on the left) was smoothed with it: the bay's shallow end pulled the river's in to a funnel. Each is now smoothed on its own;
  - the clearance from other stretches of road is checked every fifth sample, only as far out as that sample wanted. Where that sample was still the bay's, the check stopped at about 100 m and capped the river beside it. It now checks as far as the widest of the five.

  This changes today's 3D drive as well: its river is the same water. Where no bend stops it, every river runs out to 1,500 m on both sides; no song has a block past a river's end within its span. Sandstorm's bridge, benched: p95 10.5 ms at 1440p (the section before it 9.4), inside the 16 ms budget.

  Two exits land in the river: Get Lucky's at 13,013 m and Once Upon a Time's at 8,694 m. Their streets run square out from 105 to 660 m along the river's middle, in today's drive too. With the river at 600 m they reached land only at their last 60 m; at 1,500 m they lie on the water all the way, and the grid has no street there to join them to. The exits are planned before the bridge (the landmarks keep clear of the exits, not the exits of the river), so this wants the exits planned clear of the bridge's river. *Fixed in section 12.*
- **The tests** gained two: no block over a street's carriageway (an alley through its own block aside), and one street halfway between two stretches' cities, never two running together for more than a junction's 15 m. All 46 drive tests pass.
- **The planning time** stays where G1 had it, measured song by song in a process of its own at half the CPU: Sandstorm 115 to 180 ms, Children about 150, Blackstar about 175, One about 290, Becoming Insane about 245. (The tests' printed times run higher: their files run side by side, and each song's first plan is a cold start.) Two lookups keep it there: a lot's check that its street runs in front of it finds the street's segments in 40 m cells, not along the whole street, and the wedges' check against the streets samples only the segments near the wedge.

## 12. The straight river and the exits (2026-12-18, after section 11)

- **The river's course.** The river is now a strip of its own in the world (`planRiver` in landmarks-plan.ts), no longer the road's frame. Its axis is the line square to the road at the middle of the bridge's span, and its banks are straight lines parallel to it, through the road at the span's ends (0.65 of the way from the main span's ends to the side spans' ends, as before). It is one width all the way out: Amaranth 326 m, Once Upon a Time 328, Get Lucky 337, Children 458, Sandstorm 542, Becoming Insane 552. It runs 1,500 m out each side (`RIVER_MOST`, now in landmarks-plan.ts), stopping `RIVER_CLEAR` (17.5 m) short of any other stretch of the road, and its own stretch of road past the span never comes inside its banks. All six rivers reach 1,500 m on both sides; none had to stop short.
- **On a bend's inside.** Five of the six rivers lie on bends, which turn 19 to 35 degrees across the span. On a bend's inside, the road's frame folds at about 0.7 of the radius: Get Lucky's about 390 m out, Amaranth's 480, Children's 590, Becoming Insane's 1,010 and Sandstorm's 1,170. The river no longer stops there. Its water, its walls and the land beyond its banks are drawn from the strip itself, so they run on straight past the fold to 1,500 m. The frame's own view of the water (`Water.near/far`, which the bays, the floor's strips and the grid's bands read) still stops at the fold. Past it, the bend's wedge blocks are cut along the banks, as every block the river reaches is.
- **What reads it.**
  - **ground.ts.** `Water` keeps the bays (`bay.near/far`) apart from the river (`river`); `near/far` is their union in the frame's view, capped at the fold. `bay.open` marks a bay's edge that meets the river: one body of water, with no wall and no glow there. `bank` marks a far edge that is the river's bank, with land beyond it. `buildWater` draws the river as a ladder of rungs parallel to its axis, from the deck's edge out to its ends in 60 m steps, so it never folds. `buildFloor` lays land from the bank outwards wherever the frame's far edge is the river's bank.
  - **shore.ts.** Sea walls run along both banks in 8 m pieces (none where a bay opens into the river) and across each end.
  - **grid-plan.ts.**
    - Every block the river reaches into is cut along its banks, `RIVER_EDGE` (14 m) from the water, which leaves room for the bank street and its pavement. Blocks are also cut past the river's ends, the way the halfway streets cut them.
    - A street over the river goes, or stops at the bank street. Each bank street is one straight line in the world, from where it crosses the road (under the deck, or at the kerb) to 10 m past the last block along it.
    - The forced bank cross streets are gone, and the halfway streets and the diagonals stop short of the river.
    - The streets' trim against the river looks every 20 m first, and samples every 4 m only near the river; without that first look it cost 7 to 17 ms a plan.
  - **drive-map.ts** draws the river as its strip.
  - **The landmarks** keep 10 m clear of the river as well. No landmark moved in any of the 13 songs.
- **The exits.** `planExits` now takes the river, planned from the route alone before the exits, and leaves out any exit whose ramp or street comes within `EXIT_RIVER` of the water (the exit's half width and 14 m). That drops the two from section 11: Get Lucky's at 13,013 m and Once Upon a Time's at 8,694 m. No other exit in the 13 songs changed. Get Lucky now has 7 exits, all joined; Once Upon a Time has 1. Moving an exit off the water would have put it somewhere the route's planning never chose, so the two are left out.
- **The tests.**
  - grid-plan.test.ts: no block over the river (its corners and points inside it, 5 m clear); the exits test without its skip; and a new test that no exit's ramp or street comes within 2 m beyond its half width of a river, on every song with one.
  - ground.test.ts: a new test that the river is a straight course of one width out to its ends, its first and last rungs on its banks, never within 9 m of another stretch's road, and its own road never inside its banks.
  - All 48 drive tests pass.
- **The planning time,** song by song in a process of its own at half the CPU: the median of 15 plans after the first, with main measured the same way in the same hour. The figures sit within the run-to-run spread of main's. They are inside section 11's figures except Becoming Insane's, which main also measures above section 11's today.

  | Song | This branch (ms) | Main (ms) |
  |---|---|---|
  | Sandstorm | 119 | 109 |
  | Children | 133 | 139 |
  | Blackstar | 156 | 166 |
  | One | 273 | 277 |
  | Becoming Insane | 265 | 253 |
  | Amaranth | 115 | 105 |
  | Get Lucky | 156 | 150 |
  | Once Upon a Time | 117 | 107 |
- **The bench,** at Sandstorm's bridge (the waterfront's high shot, at 107.8 s) at 1440p: p95 11.2 to 11.4 ms, where main measured 12.2 in the same hour. The section before it measured 8.4 to 9.5 ms (main 8.9). Both are inside the 16 ms budget.

## 13. What G2 built (2026-12-18, overnight)

The owner: *"start phase G2"*.

- **The files.**
  - `rig/src/drive/streets-plan.ts`: the drawing's plan, pure and tested. `drawnStreets` takes the plan's streets (not the road itself) and each joined exit's street; `planStreetDraw` finds where they cross and meet, cuts each street into links between its junctions, and lays each junction's patch and corners, the lamps and the signals.
  - `rig/src/drive/streets.ts`: the ground built from it, one material for all of it (`buildStreets`).
  - `rig/src/drive/streets.test.ts`: its tests, on every song in `maps/`.
  - The map page's **D** key (`&drawn=1`; `DRAWN=1` for `shot-map.mjs`) draws the streets as drawn: the links' carriageways and pavements, the junctions' patches (pink) and corners (blue), the lamps and the signals.
- **The streets.**
  - Each street is cut at its junctions into **links**. A link is a carriageway on the ground (2 cm up, over the ground's plane with a depth bias, as the floor was), a kerb's face and a pavement each side at 15 cm, the kerb's edge lit. An avenue has a raised median down its middle, stopping short of the crossings at its ends.
  - At each **junction** the streets' carriageways meet in one patch of plain carriageway (the hull of every street's cut across its carriageway), and a pavement corner fills each gap between two streets leaving it, its kerb cut across the corner as a chamfer, lit along it.
  - Where two junctions along a street are close (under 24 m) they are one; farther apart, where a slight angle would make each one's cut long, each is cut back to the middle between them (one does not swallow the next).
  - A street's end that stops a little short of another (at its pavement) runs on to its middle line, so that it meets it at a junction. An alley's ends stay at the blocks' edges: it crosses the pavement as a driveway.
  - A cross street that meets the road starts at the road's pavement, 12 m out: under a deck, across the strip at grade, or beside the highway (there its first junction is the frontage street's). The road, its pavements and the street under a high deck stay as they were.
  - A joined exit's street is drawn by the grid from where it is full width (5 points past its landing; freeway.ts draws the ramp and the street's first 30 m as before), round its turn while it stays at 45 degrees or more to its cross street and clear of its carriageway, then straight on to the cross street at 60 degrees: a junction, not a merge alongside.
- **The markings,** in the shader from each link's own coordinates (along it, across it, its length, and what its ends meet):
  - a local street's middle dashed, doubled or none; an avenue's lane line either side of its median; an alley none;
  - at a junction a crossing, phase 5's mix (none, a zebra with narrow or wide bars, a ladder, two lines, a painted band), and a stop line across the lane coming in, on its right; with every signalled crossing and a third of the others;
  - at the road's crossroads on the street districts, the crossing phase 5 painted on the floor, now on the cross street.
- **The lamps.** Every 34 m along a local street, a bank street, the frontage and an exit's street, on alternate sides; every 38 m on an avenue, in pairs. Their poles and heads are the road's (city.ts), their pools of light worked out in the ground's shader from where the link's lamps stand (none drawn as quads). An avenue's lamps are in the section's colour, as the road's in the synth; the others sodium or white. A lamp where another street runs, an alley's mouth or the road's pavement is left out, and its pool with it.
- **The signals:** at a junction where an avenue meets another street (three arms or more), a post on each arm's corner, its arm over the street coming in, the streets one way green and the other red. They are props.ts's piece, drawn within 450 m of the camera.
- **The blocks' ground:** paving at the kerb's height, a little lighter or darker block to block; a park's dark green; a plaza's lighter paving and its tiles; a yard's and the port's concrete; an infield's dirt. An alley's strip is cut out of its block. A park strip, a rail line on its bed (its rails) and a canal (below the ground, its edges lit) for the seams.
- **The floor** (ground.ts) keeps only the street under a high deck; its painted cross streets, back streets and frontage road retire. The fake lamps down the old cross streets and the corner signals at the road's crossroads go too: the grid's lamps and signals stand there now.
- **The freeway:** no pylon under the deck where a cross street passes under it, and each joined exit's street stops where the grid's takes it on.
- **The crossing decks** (freeway-plan.ts) are now square across the road, or turned 34 to 51 degrees as a diagonal avenue. Turned up to 23 degrees, as they were, a deck's diagonal avenue ran beside a square cross street for hundreds of metres (Sandstorm's at 11,793 m: 19 m apart, one deck turned 1.2 degrees), and every square street it crossed met it at a slight angle, its crossing a block long; one junction swallowed eleven streets. The planner's diagonal now stops before its carriageway reaches a landmark's or the port's block (it stopped when its middle line did), and a lot whose front a street's carriageway reaches is left out (one in Amaranth, where a halfway avenue runs past a block's outer corner to meet the other stretch's).
- **Till G3: the blocks filled with boxes.** With the streets drawn, the rows' and the skyline's buildings keep off them, and the blocks between stood empty out to the reach: a street grid with nothing on it. So each lot of a built block or a superblock holds a box for now, round the rows' and the far skyline's buildings (the skyline's towers in the grid's districts give way to them). Its height goes by its district and how far out: downtown tallest near the road and lower out to the reach, a tower now and then; the strip low; the waterfront's lofts; the highway's warehouses and depots, a mid-rise or a tower now and then. A tall one steps back once or twice. These are the plan's far stand-ins (section 6); G3 builds the blocks from the kit by recipe. `?gridfill=0` leaves the blocks empty; `?grid=0` draws the city as before the grid.
- **The numbers.**
  - **What it is,** for Sandstorm: 521 streets drawn, 1,554 junctions, 3,077 links, 9,333 lamps, 3,029 signals, the ground 277k triangles; 6,149 boxes in its 6,590 lots. Becoming Insane, the biggest city (26 km of road): 1,216 streets, 3,467 junctions, 20,956 lamps, 623k triangles, 14,600 boxes.
  - **Planning and building:** the drawing planned in 57 to 108 ms a song; the ground built in 84 to 213 ms; the grid's whole plan, the layout with it, 209 to 459 ms. The whole city now builds in 852 ms for Sandstorm and 1,431 ms for Becoming Insane (about 650 ms before; the owner's limit 2 s).
  - **The frame:** the grid's ground, lamps and boxes in cells of 400 m, as first built, cost a draw a cell in each pass: Sandstorm's heaviest row (its ramp at 144.1 s, the front shot) went from 975 draws to 1,842, and its worst steady frame from 5.51 to 9.05 ms. In cells of 1200 m (the lamps and the boxes) and 800 m (the ground), its draws there are 1,086 and the worst steady frame 6.17 ms; Children's 6.12 ms; Sk8er Boi's 5.05 ms. The budget is 16 ms; the grid plan's target was about 9.
  - **Where the draws were,** at that row with 400 m cells: the lamps 538, the boxes 257, the ground 175; the signals (shown within 450 m) next to none.
- **The tests** (`streets.test.ts`, on every song): planned within half a second, the same each time; every link on its street, with length, none overlapping; every junction's patch convex and holding its arms' cuts; a cross street from the road starting at its pavement; no lamp or signal in a carriageway or on the road; signals only at an avenue's junctions; each joined exit's street meeting its cross street at a junction, at a fair angle; the decks square or turned 34 to 52 degrees. All 57 drive tests pass.
- **Seen in the captures** (rig/spike/g2-*.png, not committed): down five of Sandstorm's cross streets with `?cam=down&down=<s>,<side>,<up>` (a check camera: on the road's pavement at s, looking out down the cross street); from the high, over and chase shots in Sandstorm, Children, Sk8er Boi and Blackstar; and the map's drawn layer (D). Where a diagonal avenue crosses the square streets its junctions are longer, as an oblique crossing is. From above, the strip's boxes are a field of near alike low boxes: what G3's buildings replace.
- **Not done in G2:**
  - the street furniture along the grid's pavements (bus shelters, benches, kiosks): with G3, where the buildings say where people are;
  - arrows on the lanes coming to a junction;
  - building ahead of the car: all of it is built at load (G4).

## 14. What G3 built (2026-12-18)

The owner: *"commit it and move to G3"*.

- **The files.**
  - `rig/src/drive/blocks-plan.ts`: the blocks' plan, pure and seeded. `planBlocks(route, gridPlan)` gives each lot of a built block a recipe, and each special block what fills it.
  - `rig/src/drive/blocks-plan.test.ts`: its tests, on every song in `maps/`.
  - city.ts builds it.
  - lots.ts takes a grid lot's own frame and its ground's height, and has three new pieces: a fountain, a rail track and a flatcar.
  - kit-build.ts takes a corner lot.
- **A lot's recipe.**
  - **Its height,** by its family and how far out it stands:
    - downtown: the district's height (from the section's style, as the rows' was), lower out to the reach; a tower of 90 to 240 m now and then, more often near the road and in the middle of a downtown run; a corner 15 % taller;
    - the strip: 6 to 22 m on the road, 5 to 17 behind it, now and then 24 to 44;
    - the waterfront: 8 to 30 m, now and then 40 to 90;
    - the highway: its front row (on the frontage street) mostly 6 to 18 m, under the deck, with a 30 to 80 m tower one time in seven; behind it sheds and depots, a mid-rise one time in four, a tower one in twenty.
  - **Its style,** by its family and its height (low under 18 m, tall over 60):

    | Family | Low | Mid | Tall |
    |---|---|---|---|
    | downtown | flats, shopfronts, brutalist, Deco | glass, Deco, brutalist, megablock, flats | glass, Deco, retro, megablock, brutalist |
    | strip | neon rows, flats | flats, megablock, neon rows | megablock, glass, retro |
    | waterfront | sheds, flats, Deco | Deco, flats, glass, sheds | glass, Deco, retro |
    | highway | sheds, flats, brutalist | megablock, brutalist, glass, Deco | megablock, glass, brutalist, retro |

  - **A corner lot** gets the kit's corner shapes 2.5 times as often: the glass tower's cut and round corners, Deco's cut corner, a podium, an L.
  - **A vista** (the lot a cross street's view ends on) is at least 70 m tall downtown, 40 on the waterfront and the highway and 28 on the strip, in a style with a top: a spire, a crown, a needle or a saucer.
  - **Within `KIT_OUT` (170 m) of the road's middle** it is built from the kit: the front blocks and the band behind them, about as many buildings as the rows had (Sandstorm's 1,143 grid lots and the outskirts' 69, against the rows' 1,151).
  - **Past it** it is a box of its massing:
    - plain, with a plant room on half the roofs;
    - a podium and a tower;
    - setbacks;
    - twins on a podium;
    - a row of two or three narrow ones (the strip's);
    - a shed with its office at a front corner and a roof light along it (the highway's and the waterfront's).

    A crown's neon goes on one in three of those under 30 m.
  - **Left open.** On the road, the front row's odds (phase 5). Behind it, less often: parking, a building site, now and then a plaza or a park. On a highway corner, a gas station one time in eleven.
  - **Its signs** on its front, toward its street, within 260 m of the road: the front row's own on the road, a third as many on the other streets (three quarters on the strip).
- **The special blocks,** filled within `FILL_OUT` (600 m) of the road:
  - **a park** (and the bridge's riverside parks): lamps round its edge every 24 m; a fountain in its middle, with benches round it, if it holds a 20 m square; palms, about one to every 260 m², up to 90;
  - **a plaza:** a sculpture scaled to it, planters and benches round it, palms in rows along its long sides, lamps at its corners;
  - **a campus:** its buildings along its long sides (brutalist, glass or flats, 14 to 32 m), facing a lawn of palms;
  - **a market:** its hall, a shed over most of the block;
  - **a yard or a depot:** rows of containers two wide, stacked one to three high, poles along the aisles, box trucks and vans parked along the side toward the road; a depot also has a shed at one end;
  - **a rail yard:** tracks along it 5 m apart, as long as it holds them; on most of them a train of flatcars, nearly all carrying a container; poles between some.
- **The rows retire** where the grid is: the front row, the row behind it and the skyline. The far skyline now stands only past the grid's reach. The outskirts and the tunnels keep theirs. The highway's billboards stand on the pavement between the road and the frontage street, 14 m out; at 17 m they stood on the frontage street's carriageway.
- **Downtown's skybridges** (freeway.ts) take their ends from the grid's front row on the road.
- **The street furniture** along the grid's pavements, deferred from G2:
  - within 260 m of the road, each district its share: the strip the most, then downtown and the waterfront, the highway's sheds and yards next to none;
  - clear of the junctions and the lamps;
  - a shelter now and then on an avenue, benches, bins, hydrants at the kerb, phone booths, vending machines and news stands;
  - props.ts's pieces, drawn in the signals' cells, within 450 m of the camera.
- **Drawing it.**
  - The kit's buildings go into the kit's chunks along the road (`KIT_RINGS`), with their stand-ins. In each chunk the buildings nearest the road come first, so that a camera on the road draws the ones in front before the ones they hide.
  - The boxes go into the world's 1,200 m cells, as G2's did.
  - The lots' pieces (the open lots, the parks', the plazas', the yards' and the rail yards') are drawn in 1,200 m cells, each only within 900 m of the camera. They were one mesh a piece for the whole song, which was fine for the front row's few but not for thousands of palms and containers.
- **Two things found while measuring.**
  1. **The kit's roofs were never drawn.** Since phase 2, each chunk's caps (its buildings' roofs) were in none of the kit's rings, so they stayed hidden. From the high and over shots, the buildings were open boxes, their dark insides standing in for roofs. They are now drawn with the walls.
  2. **The wet road's mirror drew the kit as the picture does,** the walls in full near the camera and flat further off: a second full city every frame. The mirrors now draw a ring coarser: the flat walls in the near ring, the stand-in boxes past it (layers `MIRRORS_ONLY` and `PICTURE_ONLY`, ground.ts). The water's mirror sees the same.
- **The flat ring ends at 400 m** (`KIT_RINGS`, was 700). Downtown's kit drawn flat from 400 to 700 m cost Sandstorm's chase about 5 ms more than its stand-ins, and the haze hides all but a little past 500 m.
- **The cost, found and cut.** As first built, Sandstorm's worst steady frame was 13.84 ms (its downtown chase at 51 s, from 6.17 with G2's boxes). At its four heaviest rows (worst steady, ms):

  | Try | 37 s highway high | 51 s downtown chase | 68.8 s downtown front | 144.1 s ramp front |
  |---|---|---|---|---|
  | as first built | 9.21 | 14.33 | 12.29 | 10.05 |
  | near ring 120 m (`kitnear`) | 9.45 | 14.16 | 12.23 | 8.57 |
  | the kit to 100 m (`kitout`) | 8.12 | 10.47 | 9.53 | 7.60 |
  | no grid | 7.99 | 7.91 | 7.49 | 9.84 |
  | everything flat | | 10.07 | 9.80 | |
  | the kit as boxes (`kit=0`) | | 5.02 | 5.76 | |
  | flat to 400 m, stand-ins past (`kitmid=400`) | | 8.96 | 9.37 | 8.35 |
  | **the mirrors a ring coarser, flat to 400 m, nearest first** | **6.26** | **8.14** | **7.30** | **8.38** |

  The flat walls cost about as much as the full ones (a tower is over a thousand pieces either way: Deco 114,000 triangles in full, 32,000 flat), and the mirror drew them all a second time.
- **The numbers.**
  - **What it is,** for Sandstorm: 1,212 buildings from the kit in all (476,382 pieces; the rows' 415,000 before), 5,261 boxes, 130 lots left open, 66 special blocks filled (4,437 pieces, 1,082 palms, 126 trucks), 2,649 pieces of street furniture.
  - **Planning:** the blocks plan in 20 to 64 ms a song.
  - **Building:** Sandstorm 1.0 s (0.85 with G2's boxes); One 1.66 s; Becoming Insane, the largest city (2,978 buildings from the kit, 1.42 million pieces), 1.81 s. As first built Becoming Insane took 2.05 s, over the owner's 2 s; writing the kit's instances straight into their buffers (kit-draw.ts: no matrix objects, its bounds worked out as it goes, its meshes made empty and filled once) and leaving out the point tests on a square roof (kit-build.ts) brought it back.
  - **The frame,** worst steady at 1440p: Sandstorm 7.28 ms (6.17 with G2's boxes; its ramp at 144 s, from the front), Children 6.33 (6.12), Sk8er Boi 5.72 (5.05). The budget is 16 ms; the grid plan's target was about 9.
- **The tests** (`blocks-plan.test.ts`, on every song):
  - planned within half a second, and the same each time;
  - every building inside its lot (from the kit and as a box), its front toward its street;
  - the kit only within `KIT_OUT` and the boxes only past it; the lots left open only within it and only where they fit;
  - each building's style its family's for its height, and its height within its family's; a vista with a top where its style has one;
  - every special block's pieces, trucks and buildings inside it;
  - a corner lot getting the corner shapes more often.

  All 63 drive tests pass.
- **For checking:**
  - `?kitout=<m>` sets how far out the kit builds;
  - `?cam=at&at=<x>,<z>,<up>,<back>,<deg>` is a check camera looking at a place in the world;
  - `?gridfill=0` leaves the blocks empty and brings the rows back.
- **Seen in the captures** (rig/spike/g3*, not committed):
  - Sandstorm's downtown from the over, high, chase and front shots, its highway and its waterfront;
  - its special blocks and open lots from above with `?cam=at`;
  - the strip in Sk8er Boi and Blackstar, Blackstar's highway, and Children's downtown and waterfront.
- **Not done in G3:**
  - the plan's new kinds (a school, a church; the market is a shed for now);
  - paths through the parks;
  - the kit past 170 m, which G4 can take farther once it builds ahead of the car.

## 15. What G5 built (2026-12-18)

The owner: *"Sounds good!"*, to doing G5 before G4: the cities build within the 2 s goal, and the tilted aerial is the camera that shows how far out the city needs to go.

- **The aerial, tilted.** Straight down on the car is gone (the owner: *"the top down view is definitely the worst looking view, because we can't see hardly any of the city"*).
  - It stands over the road's middle `AERIAL_BACK` (62 m) behind the car and `AERIAL_UP` (66 m) over the road, and looks at the road 22 m ahead of the car: about 38 degrees down, with the car small in the lower third (route.ts, main.ts).
  - Downtown it flies down the canyon between the towers; over the highway, the waterfront and the ramps it looks out over the blocks, the streets and the water.
  - It goes over or under anything spanning the road that it would meet, whichever is nearer, eased in over 80 m: the skybridges, and the bridge's towers' beams. Spans now carry their tops as well as their undersides (freeway.ts `Span.over`; the bridge's beams added in city.ts).
  - It is never in a tunnel's block: route.ts's `TUNNEL_BARRED` checks the car and the camera 62 m behind it.
- **A new shot: the vista** (vista.ts, pure, and vista.test.ts).
  - **The shot planner asks for one** among a section's shots: in a verse, a chorus, a drop, a breakdown, a bridge and an instrumental, never first. Like the flyby, it holds two bars (`VISTA_BARS`), then the next shot.
  - **Once the city grid is planned, each ask finds its crossing.** That is a cross street on each side of the road on one line, or a cross street with no block across the road from it (the waterfront's water, a park). The car reaches it 0.4 to 3.4 s after the cut, about 1.4 s, and at least 0.8 s before the next cut. Out of a tunnel, the longer view is preferred, and a street that ends at a vista lot most of all.
  - **The camera** stands out along one of the streets, the shorter view, and looks across the road and on down the other. Where the road is raised, it stands 75 m out and 16 m over the deck, so the car shows over the parapet and the street beyond shows past it. Where the road is at grade (the strip), it stands 45 m out and 4.5 m up, in the street. It eases in toward the road at 2 m/s.
  - **An ask with no crossing gets another shot** (the chase, the front, the high or the aerial, whichever differs from the shots either side and keeps out of a tunnel). Where that would be shorter than `MIN_SHOT_S`, the shot before runs on through it. With `?grid=0` there are no vistas.
  - **How many:** 1 to 4 a song, where there is a city grid (Children 4, Becoming Insane 3, Sk8er Boi, Blackstar and Get Lucky 2, Sandstorm 1). Someone Like You has none: its two asks come between crossings.
- **Two fixes to the cuts along the way** (route.ts).
  - A passing shot's end (the cut after a flyby or a vista) now stays when a section's start comes too soon after it. The section's cut gives way to it instead. Becoming Insane's vista at bar 117 was held 7 bars: three short breaks' cuts each popped the one before.
  - The test of a passing shot's hold allows a section's start that comes within `MIN_SHOT_S` of its end.
- **The camera menu** has the vista too: a crossing every 6 s.
- **The cost.** Worst steady frame at 1440p with every row on the aerial: Sandstorm 5.25 ms, Children 5.19, Sk8er Boi 5.28. With every row on the vista where it finds one (Children), the vista rows came to at most 4.48 ms. Sandstorm as it plays is 6.97 ms (7.28 at G3). The aerial looks down on the city and sees fewer draws than the chase does.
- **The tests:** vista.test.ts, on every song:
  - every vista has its crossing, reached in time, out of a tunnel;
  - the camera is out along its cross street, on its line, in no block, at its height, and eases toward the road, looking across to the other side;
  - with the vistas placed, the cuts keep the planner's rules;
  - with no grid there is no vista.

  route.test.ts takes the vista as a passing shot and the aerial's new place behind the car. All 67 drive tests pass.
- **Seen in the captures** (rig/spike/g5*, not committed):
  - the aerial in Sandstorm's downtown, highway, ramp and river, Children's downtown and Sk8er Boi's downtown;
  - the vistas in Children, Sk8er Boi and Blackstar (down the far street between towers, and across the highway to the skyline), Sandstorm (across the water to a park) and Becoming Insane (across the bay to the port's cranes, past the bridge's cables, and across the highway in a drop).
- **For G4:** from the aerial, the city past the kit's 170 m shows as boxes near the top of the picture, and in the vistas across the highway as the skyline. Whether the kit should reach farther, and whether the grid needs its 800 m, can be judged from these two shots.

## 16. What G4 found (2026-12-18)

G4 was to build the city ahead of the car and drop it behind, settle the rings, and settle the grid's reach. The cities already build at load within the owner's goal (*"2s is the goal, but doesn't have to be a full hard limit. If most songs are under it, then we're good"*), so it was measured before anything was built. The owner: *"Close G4"*.

- **For comparing:** `?gridreach=<m>` sets the grid's reach (city.ts's `opts.gridReach` into `planGrid`), as `?kitout=<m>` sets how far out the kit builds.
- **The grid's reach, 800 m against 450 m** (`GRID_REACH`, `GRID_REACH_FALLBACK`):
  - **The frame:** Sandstorm's four heaviest rows, the setups in turn twice. At 450 m each row is 0.3 to 0.8 ms quicker (worst steady 8.3 to 8.4 ms at its ramp at 144 s, against 8.7 to 8.8).
  - **The build:** at 450 m Becoming Insane builds 0.7 s sooner (7,050 fewer boxes) and Sandstorm 0.1 s sooner.
  - **The look:** the reach changes the plan, so the city laid out differently. Past 450 m the far skyline's dark boxes stand where the grid's lit ones were. It shows where a camera looks far: the vista across the highway, and the high and over shots. From the aerial and the chase it hardly shows.
  - **Kept at 800 m.**
- **The kit past 170 m** (`KIT_OUT`):
  - **The frame:** out to 300 m, Sandstorm's rows are 0.3 to 1.3 ms slower (its downtown chase at 51 s 7.8 to 7.9 ms, against 6.6 to 6.9). Out to 450 m, worst steady 9.6 ms.
  - **The build:** out to 300 m, +0.2 s for Sandstorm and +0.15 s for Becoming Insane; out to 450 m, +0.3 and +0.65 s.
  - **The look:** next to none. Past 170 m the haze takes the kit's detail, and the boxes' painted windows read alike.
  - **Kept at 170 m.**
- **Built at load, as it is.** Building ahead of the car would bring every song to about half a second, but it is a large job, and it changes nothing seen.
  - Today's builds: Sandstorm 1.1 s, Children 1.3, One 2.0, Becoming Insane 2.2. That is 0.2 to 0.4 s over G3's measures of the same: the machine slower on the day, nothing G5 added (its vistas plan in 10 ms).
  - Most songs, three to four minutes long, build in 1 to 1.3 s; only the longest go a little over 2.
  - If the long songs' loads come to matter, the kit is most of them (Becoming Insane's 1.4 million pieces about 0.8 s). Building its chunks ahead of the car, the rest at load, would trim them without the whole job.
- **A seek's first picture:** the city is all built, and the warm-up has made every kind of thing's pipeline. The first frame after a jump takes 17 to 22 ms in the bench (its "frame 0"): one frame dropped at most.
- **The rings stay as G3 left them:** full walls within 250 m of the camera, flat walls to 400 m, the mirrors a ring coarser.
- **Next:** the world plan's phase 6, the windows and signs on the grid's buildings (docs/DRIVE-WORLD-PLAN.md).

## 17. Wrapped up: what was left for later (2026-12-18)

The grid plan is done. Nothing in it is half built. These were left for later, each its own small piece of work, none needed by the world plan's phases 6 to 8:

- **The streets:** arrows on the lanes coming to a junction (G2).
- **The blocks:**
  - the plan's other special kinds, a school and a church;
  - the market a hall of its own, where it is a shed for now;
  - paths through the parks (G3).
- **The load:** building the kit's chunks ahead of the car, the rest at load, if the longest songs' 2 s loads come to matter (G4, section 16).
- **The layout:** a straight grid the road cuts across at angles, as one district's version (section 3).
- **Already set for the phases after:**
  - phase 6 puts its windows and signs on the grid's buildings (each recipe's style, height and front, blocks-plan.ts);
  - phase 7 puts its traffic and people on the grid's streets and pavements (streets-plan.ts's links, lamps and furniture);
  - phase 8 lights it all.

## An avenue that meets its road again (2026-12-19)

Faded's drive did not start, and neither did four others of the library's 70 songs on their own seeds (Hells Bells,
Bleed, Heavyweight, 2112): 20 of 332 songs and seeds tried. A crossing deck's slanting avenue marches out from the road
until something stops it; where the road bends round to meet it again, its last point was at the road itself, so its end
was measured there, nothing of it was left, and the plan threw (`march`, grid-plan.ts). It now goes only as far as its
farthest point out. None of the 332 fails; 256 plans are the same to the last block, and the 56 others that worked
differ by a few lots. Test: `grid-plan.test.ts`, four songs and seeds that failed.
