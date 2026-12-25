# Night drive: the world pass (plan, 2026-12-17)

The plan for the city the car drives through: buildings, the freeway, the districts, windows, signs. It covers section D of the review (docs/DRIVE-REVIEW-2026-12-17.md, items 25–27 and 30) and replaces item 26's five shapes.

The owner's words:

- *"we need to add a lot of detail to the world. from buildings, and lamp posts, and all that, to the signs, and ground, and background, and everything"*
- *"I want to have a large variety of building. maybe we come up with a system that uses building blocks to build more kinds of buildings procedurally"*
- *"we don't have to have every inch of space covered, but empty space needs to look intentional and not just incomplete. it should feel like driving down a stylized Night City freeway from cyberpunk. we don't want the same level of detail as there, but we do want it to feel crafted and complete."*

Where it sits in the agreed order:
1. The blast cut to drops.
2. The music's homes, settled on paper.
3. **This world pass.**
4. The music pass (review section C), tuned on the finished world.
5. An intro and an outro.

## The goal

**The idea in one line (the owner, 2026-12-17):** *"The car represents the viewer and should have a smooth ride THROUGH the music that is 'played' via all of the environment."* The car and the camera stay smooth; the city, the road, the lights and the sky play the song around them. And: *"The car isn't playing any of the music, it is driving through and experiencing the music all around it."* The owner then: *"maybe some elements involving the car are fine, but just noting down the ideas I'm having for the feel of things."* So it is a direction, not a rule: the music pass weighs what the car plays today (its kick lights on the nose's bar and the exhausts, its strips beating with the kick and flaring on a drop, its lines and underglow brightening with the low end, the blast's rings running out from it) and moves most of it into the world, keeping what still feels like the car riding through the music. The world's light on the car (the lamps passing over its paint, the reflections) is the world's, and stays.

**The mood.** A stylized cyberpunk megacity seen from a freeway: elevated roads between towers, huge residential blocks, layered signs, the city lit from inside. The owner named Night City as the reference for the feel. Everything we build is our own: no names, logos, landmarks, signs or designs taken from the game.

**The level of detail.** Far below the game's, in the synth look's language:
- dark forms;
- glowing lines on the edges that matter;
- the colour carried by lit things: windows, signs, strips, crowns.

**Three tests every frame should pass:**
1. **Nothing looks unfinished.** Every edge ends in something made (a curb, a parapet, a fence, a barrier), and every gap has a reason.
2. **Every layer is there:**
   - the foreground (barriers, poles, gantries), which also sells the speed;
   - the near buildings;
   - the middle rows;
   - the far skyline;
   - the sky.
3. **Variety where the eye looks at speed.** At 200 km/h you pass hundreds of buildings a minute. What reads is the shape against the glowing sky and the street level beside the car, so variety goes there first, and wall detail fills the middle.

## Where we start

- **Buildings.** Every building is one box, its look painted on by a shader: floor lines, 2 m window squares, a crown colour. They are drawn as instanced boxes in 350 m chunks along the road.
- **Districts.** Each section's job picks one:

  | Section | District |
  |---|---|
  | intro, outro | outskirts |
  | verse, break | downtown |
  | chorus, drop | highway (22 m up) |
  | build | ramp |
  | hole, bridge | tunnel |
  | breakdown | waterfront |
  | instrumental | strip |

- **The street.** Lamps stand on the beats and gates on the downbeats. Signs are flat panels with made-up glyphs. A ring of far towers makes the skyline, and the ground grid covers the open land.
- **Frame time.** The worst p95 is about 12 ms of the 16 ms budget at 1440p, so about 4 ms is left for this pass and the music pass together.
- **The cars.** The Blender cars show the pipeline to reuse: a headless Blender script writes GLBs with named parts, and the page lights each part its own way.

**What stays** (the review's "what works"):
- the downtown canyon with the sun at the street's end;
- the beat-locked lamps and gates;
- the layering in the high shot.

## 1. The freeway as the spine (decided)

**Decided by the owner, 2026-12-17:** *"yes, freeway as the spine"*. The road is a freeway for the whole song. Only its height and its surroundings change from district to district.

**Timing stays as it is.** The distance per beat, where the lamps and gates fall, and where sections change all stay as they are. Only heights and what's built around the road change, so the music's timing needs no retuning.

| District | The freeway there |
|---|---|
| downtown (verse) | a deck 8–12 m up in a canyon of towers, skybridges crossing above, the street visible below |
| highway (chorus, drop) | high (22 m, as today) and open: interchange stacks, other decks crossing above and below, light towers, the skyline wide |
| ramp (build) | climbing, gantries coming closer together through the build |
| tunnel (hole, bridge) | through a megablock: tiled walls, light strips, openings into the building's insides |
| waterfront (breakdown) | a bridge or causeway over water, the far shore lit |
| strip (instrumental) | down at street level beside a market strip, signs right up to the barrier |
| outskirts (intro, outro) | a causeway across open land: refineries, pylons, a motel; the city ahead (intro) or behind (outro) |

**The freeway's own kit** is the foreground, on screen all the time:
- the deck's edge and its expansion joints;
- barriers with light strips (the guitar's home);
- lamp posts at an even spacing (the kick's home);
- pylons under the deck;
- gantries;
- light towers;
- emergency bays;
- ramps splitting off.

**Exit signs.** A gantry before each section change names the next district with a made-up name drawn from the seed. It's a crafted touch, and it tells the viewer something is coming.

## 2. The building kit

### The grid everything snaps to

- **Sizes.** One floor is 3.6 m (as today), one bay 3 m across, one depth module 3 m. Every piece is a whole number of bays wide and floors tall, so any piece meets any other flush.
- **Pivots.** Each piece pivots at its bottom front corner, and it declares what may sit on it, beside it and above it.

### The pieces, by role

- **Street level:**
  - shopfronts, lobbies with canopies, colonnades, pilotis (columns under an overhang);
  - garage entrances, roller doors, loading docks, market stalls;
  - blank walls with pipes.
- **Floors:** bays of a dozen window types:
  - punched windows, slits, ribbon windows;
  - curtain wall with mullions, vertical fins, louvres;
  - balconies, concrete panels, fire escapes, pinstripes.

  Each comes with square, angled and round corners.
- **Transitions:** setback ledges, cornices, belt courses, a podium's roof, a mechanical floor band, a sky lobby.
- **Tops:**
  - a flat roof with a parapet, an Art Deco stepped crown, a spire, a pyramid, a dome;
  - a helipad, a sloped glass roof, a lit crown ring;
  - a billboard frame, rooftop letters.
- **Clutter:** water tanks, AC units, antenna fields, dishes, vents, ladders, warning lights, cooling towers, pipes.
- **Attachments:** awnings, blade signs, balconies, fire escapes, cables between buildings, skybridges.

### The styles

Eight families. Each building takes one, so its pieces belong together.

| Style | Where | Shape | Street level | Floors | Top |
|---|---|---|---|---|---|
| Corporate glass | downtown | slim towers, setbacks | lobby with canopy | curtain wall, fins | lit crown ring, emblem panel (our own), spire |
| Art Deco | downtown, waterfront | stepped setbacks | colonnade | pinstripes, punched windows | stepped crown, spire, floodlit |
| Megablock | highway, tunnel | huge slabs, 100 m and more | garages, market stalls | balconies, AC units | antenna fields, tanks |
| Brutalist | ramp, highway | heavy blocks, cantilevers | pilotis | concrete panels, deep slits | service towers |
| Mid-rise flats | strip edges, outskirts | 4–10 floors | shops | punched windows, fire escapes | tanks, dishes |
| Neon strip | strip | narrow 1–3 bay buildings shoulder to shoulder | shopfronts, awnings, stalls with string lights | few windows, covered in signs | rooftop letters, billboards |
| Industrial | outskirts, waterfront | sheds, silos, stacks | roller doors, loading docks | corrugated walls, high windows | flare stacks, pipes, gantries |
| Retro-futurist | anywhere, rare | rounded towers, cantilevered discs | glass lobby | ribbon windows | dishes, saucer tops |

Plus infrastructure:
- parking garages;
- power pylons with wires;
- water towers;
- billboards on poles;
- a rail viaduct.

### The rules that build a building

Every step is drawn from the seed, so the same song always builds the same city.

1. **The lot.** The district's frontage rules (as today: width, gap, depth, setback from the road) give a lot. The lot gets a footprint: a rectangle, an L, a U, cut corners, round, twin towers on a base, or stepped.
2. **The style,** weighted by the district and by the song's city (section 11).
3. **The base:** 1–3 floors of the style's street-level pieces, with corners to match the footprint.
4. **The body:** floors in segments.
   - A setback every few floors, by the style.
   - A segment may change its bay type: a mechanical band, a sky lobby.
5. **The top:** the style's crowns. Clutter is scattered on the flat roof areas by rules: no overlaps, set back from the edges.
6. **Attachments:** signs by the district's density, awnings, fire escapes.
7. **Lights:**
   - windows lit by the style: offices whole floors, flats scattered and warm;
   - crown lights;
   - warning lights on the tallest buildings.

### How much variety

- **Phase 1:** 3 styles, about 30 pieces.
- **The full kit:** 8 styles, about 150 pieces, plus about 40 clutter and street props. Each piece has 2–3 variants.

That gives thousands of distinct buildings before colour, and the gallery (phase 1) is where we check that it holds up.

### Landmarks

A few unique set pieces per song, from a seeded pool, placed at the song's big moments. Each song gets a skyline you could remember it by. For example:
- a supertall with a lit crown that the first drop drives toward;
- a giant hologram over the freeway at the last chorus;
- a stadium;
- a suspension bridge for the waterfront;
- a huge interchange.

## 3. Empty space, on purpose

**Every gap has a reason:**
- a cross street, with signals, a view down it and traffic crossing below;
- a plaza with a light sculpture;
- a parking lot with its lines and a few cars;
- a construction site, with a crane, scaffolding, work lights and a fence;
- a park with neon palms;
- a rail cut with a train now and then;
- water.

**Nothing ends raw:**
- buildings stand on sidewalks or plinths;
- lots have curbs, fences or walls;
- no bare grid shows between buildings in the city. The grid stays for open land and the synth's ground beyond.

**Open views are composed.** The city opens toward the sun and the skyline at musical moments (a chorus, a drop), and the downtown canyon frames the sun.

**Every layer is always there.** Its density changes by district, but a layer only drops out by design: open water, the causeway across the outskirts.

**No visible end to the city.** Haze, the skyline and the mountains take over at the distance.

## 4. The districts (review item 25)

| District | Its kit and props |
|---|---|
| Downtown | glass and Deco towers, skybridges, big boards on the towers, plazas, street level busy below |
| Highway, ramp | megablocks and brutalist blocks, interchange stacks, light towers, sound walls, the city below |
| Tunnel | tiled walls, ceiling strips every few metres (the beat's strip bright), exit signs, openings into the building's insides |
| Waterfront | real water (no grid, fully wet, ripples breaking the reflections into dashes, a glitter path under the sun), a lit shoreline and sea wall, piers, container cranes, ships |
| Strip | neon strip buildings, markets with string lights, motels, arcades, marquees with chasing bulbs |
| Outskirts | industrial sheds, refineries with flare stacks, pylons with wires, a gas station, a motel, neon palms, roadside billboards |

**Street furniture** where the camera comes close: traffic lights, bus stops, benches, hydrants, phone booths, vending machines, newsstands, bins, steam vents.

## 5. Windows (review item 27)

- **Types.** Each style has its own window types, built into its floor pieces.
- **How many are lit.** About 8–14 % lit overall, set by the style:
  - offices: whole floors;
  - flats: scattered and warm;
  - a few: TV-blue flicker.

  Unlit windows are dark, not grey.
- **Rooms behind the glass.** Near windows show a faked room through the glass (interior mapping: a shader trick, no geometry): a back wall, a floor, a ceiling light, sometimes blinds or a silhouette.
- **Addressable.** Every window knows its building, floor and bay, so the piano can light single windows in the music pass.

## 6. Signs (review item 30)

- **Shapes:**
  - vertical blades, boxes, rooftop letters, arrows, circles;
  - marquees with chasing bulbs;
  - freeway gantry signs;
  - huge holograms.
- **Words:**
  - a bank of made-up words, English-like and Japanese-style;
  - all our own: no real brands, never lyrics;
  - drawn with a signed-distance font atlas made at build time, strokes at least 1.2 px.
- **Motion:** chasing lights, scrolling, flicker (the snare's home in the music pass).
- **Billboards:** the cover art under the rig's cover rules, or abstract loops.
- **The fix for flicker:** boards on one wall are offset from each other, so they no longer z-fight.
- **Density by district:** the strip dense, downtown big boards and crowns, the outskirts sparse roadside boards.
- **Music on the signs (the owner, 2026-12-17, on phase 3's gantries: for the music pass, the build itself "looks good for now").** Put the music on the signs: what they say tied to the song, not only place names; or a countdown, signs passing one after another with one number each (a build counting down to its drop, say). Never lyrics, as everywhere.
- **The song itself on the city (the owner, 2026-12-17).** The song's title or artist on signs or across a building's face, and its album art (the cover, under the rig's cover rules) on billboards and the like: the city made for this song. Title and artist only, from the library; never lyrics.

## 7. Life

Small and cheap, all drawn by shaders with no simulation, there so the city doesn't feel frozen:
- traffic on the streets below (pairs of headlights flowing along the street lines);
- an elevated train now and then;
- aircraft and drone lights in the sky;
- searchlights;
- steam from vents and stacks.

## 8. How detail reads in the synth look

- **Today:** near-black forms, glowing edges, lit floors.
- **The risk:** modelled pieces outlined on every crease would turn into line noise.
- **Authored lines.** Each piece carries its own lines: the major ones (the silhouette, setbacks, floor bands) bright, the minor ones dim and gone with distance.
- **Faint shading.** Faces take a faint shading from the sky's colour, the way the car's paint takes the city's light, so the forms read as solid.
- **Colour.** Lit features carry it, in the seed's colours: any hue, as decided.
- **The other looks** (now, rain, lines) still render: the pieces' parts are lit by name, like the cars'.

## 9. How it's built

- **The kit (as built in phase 1, 2026-12-17: made in code, not in Blender).** The pieces are mostly boxes and walls with holes, so they are written in code rather than by a Blender script: `rig/src/drive/kit-geo.ts` (a triangle soup: boxes, walls with set-in windows, lathes, every edge marked none, dim or bright for the lines) and `kit-pieces.ts` (the pieces: 38 so far, 8 to 192 triangles each, by style and role, a bay wide and a floor or two tall; every wall and base also has a flat far version, its windows in the same places). A change shows in the gallery the moment it is saved, and a piece can take seeded variants later. Blender stays for the shapes code draws badly (the cars; perhaps landmarks in phase 4).
- **The rules.** `rig/src/drive/kit-build.ts`: a lot to a building to a list of placed pieces. It is pure, seeded and testable. Its tests (`kit-build.test.ts`):
  - every piece well formed (lines, parts, normals, inside its tile);
  - footprints wound one way, the front edge found;
  - the same seed builds the same building, inside its lot; walls on floors, parapets and tops and clutter on the roofs, clutter apart;
  - every wall's far version flat, in its tile, a few triangles, its glass only where the piece has glass;
  - variety over 300 lots: glass 107 different buildings, Art Deco 45, megablock 282 (after the owner's look: six wall kinds, four patterns, podium and twin slabs), every shape and top seen.
  Still to add in phase 2: nothing in the road's clearance, no overlaps between neighbours.
- **Drawing.** `kit-draw.ts`: one instanced batch per piece kind (35 draws for a whole street), the lines drawn from each triangle's own edges in the shader (a set width in pixels at any distance, no line geometry), the windows lit by floor and bay from a hash (whole rows in glass, scattered in the others; a quarter of a megablock's lit ones TV-blue), the shops each their own colour and brightness. Merging was ruled out on paper (about 500 MB for 40 buildings); BatchedMesh is not needed so far.
- **The gallery.** `rig/drive-kit.html` (the pages menu: Building kit): a boulevard of 40 seeded buildings, the style picked or mixed, an orbit on each (`[` `]`), a drive-by at a set speed and a high pass. `rig/scripts/bench-kit.mjs` benches it and takes captures (`AT=name:cam:n`).
- **Phase 1's bench** (1440p, normal priority, the pane closed): 40 buildings, 47,107 pieces, 1.72 M triangles: worst p95 6.0 ms for the whole page (sky, ground, bloom and grade included); 120 buildings, 139,231 pieces, 4.73 M triangles: 7.0 ms. After the owner's look (lit lobbies, Art Deco relief, the megablock's new walls): 2.52 M triangles, 5.5 ms; 6.57 M, 8.1 ms.
- **Phase 2, into the drive (2026-12-17).** The synth's front and second rows are kit buildings in every district but the outskirts and the tunnels (city.ts, KIT_STYLES: downtown glass and Art Deco, the highway and the strip megablocks, the waterfront Art Deco), their colours and lit share the section's, the signs moved onto their fronts over their street level. Sk8er Boi: 1,221 kit buildings, 423k pieces; Children 1,580, 509k. The city builds in about 300 ms (80 ms as boxes).
- **The distance rings as built** (city.ts, KIT_RINGS), by a 350 m chunk's nearest end from the camera:
  - within 250 m the pieces in full;
  - to 700 m the walls' flat versions (the windows in the same places and lit by the same cells, so nothing changes at the edge but the depth), the corners, parapets, tops and roofs as they are;
  - beyond, a stand-in box a roof (the old boxes' look, one draw a chunk).
  A chunk moves out a ring 40 m past its edge, so one at the edge doesn't flicker. Measured on the way: the kit in full to 650 m cost the highway's high shot 11 ms where the boxes cost 5 (its far walls' reveals and sills smaller than a pixel); flat to the end of the road, 35 ms (well over a thousand draws). Leaving the kit out of the road's mirror, or drawing front faces alone, changed nothing measurable.
- **Phase 2's bench** (repeated three times a row, the machine noisier than earlier in the day): Sk8er Boi's verse, low shot, p95 8.0 to 10.0 ms with the kit, 10.0 to 12.0 as boxes; the chorus, high shot, 13.0 to 14.6 with the kit, 11.4 to 12.6 as boxes. Thirty seconds played frame by frame through a verse into the chorus: every two-second block's p95 8.6 to 13.4 ms with the kit, 9.6 to 12.9 as boxes. A whole-song run showed the first city rows after the intro at 17 to 22 ms with the kit (boxes 9.6 and 15.0 on the same run), not seen again when those rows were repeated.
- **Phase 3, the freeway (2026-12-17).** The road a freeway the whole way, its height by district (route.ts, DECK): the highway 22 m, downtown a deck 8, 10 or 12 m up in the canyon of towers (by the section's music), the waterfront a 5 m causeway, the outskirts a 2.5 m embankment, the strip at the street; the timing untouched (distance a beat, the lamps, the section changes), only the heights. Its own kit (`freeway.ts`, the pieces made as the buildings' and drawn by kit-draw.ts, its lines lit by the music as theirs; the plan in `freeway-plan.ts`, tested in `freeway.test.ts`):
  - the deck's fascia from the barrier's top to its underside, a lit line along its foot, dim ones along its top and the road's level, a joint every 24 m; its underside drawn where it stands on pylons, the ground where it is an embankment (city.ts's barriers and surfaces);
  - hammerhead pylons every half bar where the underside is 2.5 m up or more (Sk8er Boi 208), none where a deck crosses under;
  - a gantry half a beat off the lamps before every change of district (9 in Sk8er Boi), its sign naming the district ahead: a made-up name from the seed and the section's music (the same music, the same place: "Larkin Square" both verses), the distance to it, an arrow, and an exit number;
  - an exit past each gantry where the deck is 6 m up or more: one lane curving off the right edge and down into the city at under 9 % (its own columns), the buildings kept clear of it;
  - crossing decks: one in each highway section over 500 m long, 12.5 m or more over the road (over the gates and lamps) or 10 m under it, turned up to 23 degrees, its columns every 45 m and the buildings kept clear of its line; a break's overpass is one;
  - light towers along the highway every other bar, either side in turn (none by an exit);
  - skybridges over the downtown deck between front-row towers facing each other, about one every 180 m, in 3 m glass segments, a few panes lit, neon strips at the floor and the ceiling;
  - `?freeway=0` the old piers and overpass; `?cam=side` a check camera on the ground off the road's right (not in any song's plan).
- **Phase 3's bench** (1440p, normal priority, the pane's tab blank; Sk8er Boi's two slowest rows, the freeway on and off in turn, three times): the verse, low shot, p95 8.1 to 8.9 ms with it, 8.0 to 9.1 without; the chorus, high shot, 12.7 to 14.9 with, 13.1 to 14.5 without: nothing measurable. Whole songs: worst p95 Sk8er Boi 20.5 (its first city row, as in phase 2), Children 18.3, Sandstorm 16.9. The city builds in 312 ms (276 before), Children 358 (309).
- **Phase 4, the other five styles, the clutter and the landmarks (2026-12-17).**
  - **The styles** (`kit-pieces.ts`, `kit-build.ts`; the gallery's style menu, `drive-kit.html?style=`): brutalist (slits, a grid, bands or blind ends, pilotis with the lobby lit only behind the front's middle, a cantilever, a podium, service towers on the roof), mid-rise flats (4-10 floors, punched windows, balconies, bay windows or fire escapes, shops or front doors at the street, terraces of two or three heights, a penthouse set back, water towers and hatches on the roofs), the neon strip (a row of narrow buildings a bay to three wide, 2-7 floors, sign panels on their fronts, blade signs up some, a billboard or rooftop letters on the three-bay ones), industrial (ribbed sheds, high windows and vents, roller doors and docks, north lights in rows on the deep ones, a yard with silos, a cooling tower or stacks), retro-futurist (drums and chamfered towers, ribbon windows, fins or bands, a glass drum at the street, a saucer round the shaft or on top, a needle or a dish). A new part, the sign (part 7): its colour the building's, a white tinted by it or the windows' warm, one in nine dark, one in eight buzzing; its words are phase 6's. The windows lit by style (offices a floor at a time, homes one by one, a television's blue in the flats and megablocks). 300 lots a style give 39 (industrial) to 285 (megablock) different buildings.
  - **By district** (city.ts, KIT_STYLES, the front row and the rows behind apart): downtown glass and Deco with brutalist, megablocks and a little retro; the ramp and the highway brutalist and megablocks; the waterfront Deco, sheds and flats; the strip its neon rows in front, flats and blocks behind; the outskirts sheds and flats (they were boxes). Sk8er Boi: 1211 kit buildings, every style among them; the city builds in 333 ms (312), Children 406 (358).
  - **The landmarks** (`landmarks-plan.ts`, tested in `landmarks.test.ts`; `landmarks.ts`; `?landmarks=0` none): a supertall the first drop drives toward (else the first chorus, else the loudest part): 380-540 m, glass with a spire, Deco with a spire or a crown, or retro with a needle or a saucer, bands of light round its top floors, every window lit at the most, 450-1000 m ahead of the moment's start and within 19 degrees of straight ahead, beside the road (every song has one); a stadium in about three songs in five, beside the outskirts or the highway, 185-220 m long, a roof ring with its lights or an open bowl with four floodlight masts, the pitch's lines lit (8 of 13 songs); a suspension bridge carrying the road over the water on a waterfront 364 m long or more, its main span 180-620 m between two towers either side of the road, the cables down to the deck at the middle and out to anchorages, a hanger every 10 m with a light where it meets the cable, the deck's edge girders, no pylons under the span, open water either side (6 of 13 songs). Drawn in full at every distance, through a haze a third as thick as the city's (the supertall was a dark shape at 700 m: 96 % fogged over the highway). The city keeps out of them (the road clearance's boxes). The hologram is phase 6's; the crossings stand for the interchange.
  - `?cam=over`: a check camera high behind the car, looking down the road (not in any song's plan).
- **Phase 4's bench** (1440p, normal priority, the pane's tab blank). The kit in the outskirts first cost 3 ms over them (Children's intro, high shot, median 15 ms against 11.5 as boxes), and not in its triangles (moving the rings in, or every building flat, changed nothing): in its draws, a mesh a piece kind a chunk (847 draws in that frame against 664). The chunks are 700 m now (350 before), the roofs' clutter drawn only in the near ring: those rows 10.5-11.5 ms median, 13.5-15.5 p95. Whole songs: worst p95 Sandstorm 13.9 (16.9 in phase 3), Children 18.1 (18.3), Sk8er Boi 13.0-22.6 by the run (its 45.9 s chorus, a row's first frames; 20.5); worst medians 11.6, 12.2, 12.6. The bench's rows now show the page's median time and the frame's draws.
- **The owner's notes on phase 4 (2026-12-17)**, fixed with it:
  - *"cars going the other way disappear well before they get out of range"*: the traffic was placed in a window about the car, 40 m behind it to 420-520 m ahead, so the shots looking back (front, low, flyby) saw the cars vanish 40 m past it. Now every car the air has not hidden from the camera, ahead or behind (2.3 / the fog's density, at most 1000 m), the nearest 64: 21-24 cars in Blackstar's frames where there were 7. A car is 2.7-4.1 thousand triangles.
  - *"same with the road details ahead and behind"*: the speed's dust was kept 40 m behind the car to 180 m ahead; now 30 m behind the camera to 190 m before it, the way it looks.
  - *"distant building are also very blurry"*: the speed blur was the same at every depth, so the far city was smeared as much as the walls beside the road. Now by the depth (`scenePass.getViewZNode`): in full to 30 m, a tenth of it at 300 m, none on the sky. `?blur=0` turns it off.
  - *"in Blackstar, around bar 111, the camera is going through the tunnel walls above the car"*: a tunnel's section cuts only to the chase, and with a chase before it the planner fell back to the high camera, 15 m up in the block of buildings over the road. Now no shot whose camera would stand in a tunnel's block (the high one 30 m behind the car, the aerial one over it, the flyby) at any moment it is on: it is swapped for the chase, low or front (route.ts, clearOfTunnels; tested). Blackstar's bar 111, Children's 33 and Someone Like You's 42 changed; the aerial camera's 7 m lead stops at a tunnel's mouth (main.ts), and the block's last building no longer hangs 26 m past the tunnel's end.
- **The bench read low until now (found 2026-12-17).** three draws the scene pass (and the bloom) at most once a node frame, and the frame moves on only at the screen's refresh; the bench draws its frames back to back, so whenever one came in under a refresh, the frames after it drew only the picture's last step (0.2 ms of page work, one draw). Every row's median was a mix of real and empty frames, and the "fast mode" of the earlier notes was that. The page's warm-up had the same fault (the chase and low cameras' pipelines were never built before the song). Both now move three's frame on first (main.ts drawNow; the kit gallery's bench too); the concert rig's page always did. Honest numbers, every frame drawing the city (400-600 draws): the cars and the depth blur cost nothing measurable (`?traffic=0`, `?blur=0`, three runs each way, within the runs' spread); whole songs worst p95 / median Sandstorm 17.5 / 14.6 ms, Children 12.0 / 10.1, Sk8er Boi 11.4 / 8.8. The phase 2-4 bench figures above are low by an unknown amount. Those are frames timed one at a time, the page's work, then the GPU's, then the wait for its word that it is done: an upper bound. The owner watched Sandstorm in Chrome at 3440 x 1440 "rocksteady at 100 fps", so each row now also times the **steady pace**: the same 30 frames drawn as the page's loop draws them, the next worked out while the GPU draws the last, their time over their number. Steady, at 2560 x 1440: Sandstorm 9.1 ms at the worst (its highway drop, high camera; 7.6-7.9 in its verse and builds), Children 5.1, Sk8er Boi 5.5. The steady pace is what the page plays at; the one-at-a-time p95 still shows a row's spikes.
- *"the road's draw distance is cut off when looking back a long stretch, and same with far ahead"*, *"the cars are there, but the road lines and reflections aren't"*, *"a hard horizontal line where the road turns from a road into a blank black texture"* (Sandstorm, 43.4 s). Not a draw distance (the road is one mesh, never culled): the kick rings' wake on the road (city.ts, blastGround) took an exponential of the distance past the ring, which overflowed to infinity some tens to a few hundred metres out (by the ring's size, so by the time since the last kick), and infinity times the 0 that masked it is not a number: the road and the ground past it drew black from the drive's first version. Now its power is held to the ring's inside. Found by painting the road with its own coordinates (unbroken to the far end) and then its line values (unbroken too): only the colour sum went wrong. The owner: "looks fixed in the preview to me!" Three changes made on the way stay, each for something real:
  - the wet shine is a mirror at the height of the road under the camera, and road more than half a metre off it got none, wherever the freeway rises or falls ahead or behind (28 % of the road within 600 m in Sandstorm). Now the road and its pavements take the mirror while the shift that makes in what they reflect is under about 3 degrees; the ground keeps the strict rule;
  - the lines at least most of a pixel wide, as the buildings' are (their own 10-16 cm went under a pixel a few hundred metres off and flickered);
  - the lane dashes their average where a dash and its gap are under a pixel or two.
  A lighter haze over the road (0.6 the city's) and a reversed depth buffer were tried and dropped: the haze changed nothing once the black was gone, and the depth buffer lost the mirror.
- The high camera stood on Sandstorm's crossing deck at 37 s (15 m up, where the deck spans the highway 12.5-15.5 m up), the car out of sight under it. No height over a span between the camera and the car sees the car, so it goes down under the span's underside as it comes up and back after it (main.ts; freeway.ts reports what spans the road, the crossings above it and the skybridges, as `spans`).
- **The traffic (2026-12-17).** The owner: *"none of them should be as COOL as the main car, but they should look better than they do, and having some optional things that can be mixed and matched will make a big difference. one thing we can include is just different size/shape headlights and tail lights"*. Seven kinds where there were three (rig/scripts/drive-cars.py, TRAFFIC): a hatchback, a sedan, a coupe, an SUV, a pickup, a van and a box truck, each lofted as the heroes are and subdivided once with its design lines creased (smooth panels, crisp edges), with a grille, bumpers, a lit number plate, mirrors and door handles. On each, its options, every one its own objects in the one file named `<part>_o<id>` (OPT; models.ts OPTION):
  - the headlights: a rectangle, two rounds, a slit with a running light down its end, a bar across, one big round (each with its indicator and a dark surround);
  - the tail lights: a block, a bar across, a strip up each corner, two rounds, a hook;
  - the wheels: five spokes, ten thin spokes, a hubcap, a steel wheel;
  - on the roof, one at most: rails, a taxi's sign, a roof box, a ladder rack;
  - each by its own chance: a spoiler, a push bar, a pinstripe, a sunroof, marker lamps on a cab.
  Each car on the road its own mix from the song's seed and its id (models.ts chooseVariant): one of each lamp and the wheel of what its kind has, a roof's option two times in five, the extras by their chances, a paint of twelve (most dark or pale; vans and trucks white more often; a taxi always yellow). One draw a kind as before: an option's vertices drawn to a point unless its bit is in the car's mask (city.ts trafficMaterial). The paint lit from above with the clear coat's band of the city's first colour, bright enough to tell through the grade; the outlines half the hero's (at its strength every car was the same wire drawing in one colour, the paint lost in the glow, and the traffic as loud as the car it is not to outshine). 6.5-9.2 thousand triangles a car with all its options (2.7-4.1 before). Cost: Sandstorm's steady pace at its worst 5.24 and 5.29 ms with the traffic, 5.04 and 5.10 without (two runs each way). A gallery of every kind's variants: drive-cars.html (rig/scripts/shot-cars.mjs for captures); a test (traffic.test.ts) reads each car's options from its file.
- **Phase 5, the districts (2026-12-18).** The owner: *"lets add those notes and move to phase 5"*. The captures before it found two gaps: no water at all (the waterfront and the bridge stood on the open land's grid) and the grid showing between the buildings at street level everywhere. Built in four parts, all with the freeway's kit (`?ground=0` none of them, to compare; `?groundoff=floor,water,shore,lots,props,parked` a part at a time, to measure):
  - **The city's floor** (ground.ts, buildFloor): where the city is built (every district but the outskirts, eased over 40 m at the ends), a floor from the pavements out to 260 m (to the water, or as far as a bend lets a band reach without folding over itself): near-black paving, the streets a shade darker; a cross street at every crossroads the rows leave a gap at (its kerbs, its middle dashed, a crossing striped at the pavement, a stop line); a back street between the rows; under the highway a frontage road; under a deck 4 m high or more, a street with the pylons down its middle. The open land's grid fades back in from 150 to 250 m out, and stays in the outskirts. It lies on the ground's plane with a depth bias, not above it: two planes centimetres apart fight for the pixel a few hundred metres off.
  - **The water** (ground.ts, planWater, buildWater): a bay along each waterfront stretch's open side behind a promenade (20 m out to as much as 240, closing at its ends); a river under the bridge, from bank to bank between its side spans, up to the deck's edge on both sides, out to 600 m (1,500 m since 2026-12-18, past the city grid's reach: DRIVE-GRID-PLAN.md section 11); a bay as far out as it can reach without folding on a bend or reaching another stretch of road. Since 2026-12-18 the river has a straight course of one width, square to the road at the bridge, running on past a bend's fold (DRIVE-GRID-PLAN.md section 12). Its own mirror at the water (half the picture's size, blurred): the road's is at the road's height and cut off everything below it. Ripples shift the picture sideways band by band, so a light's reflection is a column of dashes, and the sun's a glittering path. Drawn in 500 m chunks, each only within 1400 m of the camera, so away from the water the second mirror is not drawn at all. The city keeps out of it. Water in 9 of 13 songs; a river in 6.
  - **The shore** (shore.ts): a sea wall wherever water meets land (the promenade's edge, the far bank, the river's banks), a strip of light along its top: the lit shoreline, doubled in the water; piers out from the promenade into a wide bay, on piles, lamps along them, a red light at the end; lamps along the promenade; and where a bay runs wide and its far bank steady for 300 m, a port: up to six ship-to-shore cranes, their booms out over the water, one or two container ships moored under them stacked with containers, a yard of stacks behind (ports in Sandstorm, Children and Becoming Insane). Planned before the city, which keeps out of the port.
  - **The open lots** (lots.ts): a front-row lot left without a building, on purpose, by its district's odds (5-17 % of a district's lots): a parking lot (painted bays, tall poles, a booth, about half the bays taken by the traffic's own cars, each its own mix, parked, their lamps off); a plaza (a light sculpture: an upright ring, a banded spire or a stack of cubes; planters, benches, lamps); a construction site (a lit hoarding, a tower crane, a frame going up two to six floors, floodlights, cabins); a park of neon palms; in the outskirts a gas station (a canopy lit underneath, pumps, the shop, a tall price sign). And rows of neon palms along a third of the outskirts' sections. Sandstorm has 62 lots.
  - **The props** (props.ts): traffic signals at every crossroads' four corners, their arms over the road (two in five amber or red: the music pass can change them); along the pavements bus shelters with a lit board, benches, bins, hydrants, phone booths, vending machines and newsstands, the strip the most; over the strip's street, strings of bulbs from side to side every 15 m or so; across each outskirts stretch over 300 m a line of power pylons, their wires sagging between them; in the longest stretch of the outskirts, a refinery (tanks, columns ringed with light, pipe racks, a flare stack). The pylons and the refinery are planned before the city, which keeps out of them.
  - **Its cost** (1440p, normal priority, the pane's tab blank; each song with the phase on and `?ground=0`, the same hour). At first the water's mirror was drawn wherever any water lay within 1400 m (a second picture of the whole city, through haze that hid it), the floor covered the open land too (over the ground's own grid, both shaded), and the parked cars (the traffic's own models, several thousand triangles each, 222 in Sandstorm) were drawn everywhere at once: the worst steady pace 7.2 ms in Sandstorm (4.3 without) and 7.7 in Children (4.1). Now the water only within the haze's reach (1.8 / density: 480 m on the waterfront, 580 on the highway), its mirror at 0.4 of the picture and leaving out the small and low things (the traffic, the parked cars, the lots, the street furniture, the floor: a layer, ground.ts's NOT_IN_WATER); no floor over the open land; the floor, the water and then the road's surfaces drawn after everything else (what stands on them hides them); the parked cars in 400 m cells, each drawn only within 450 m. The worst steady pace: Sandstorm 5.96 ms (4.47 without), Children 5.25 (4.05), Blackstar 4.80 (4.60); the water's mirror the most of it where water is in sight (1 to 1.5 ms). The city's build at load: 650 ms in Sandstorm (396 without), 640 in Children (438).
  - **Checks.** A camera for them, `?cam=spot&spot=<lat>,<back>,<up>` (from over the road, looking at the ground beside the car's place); the bench's `EVAL=` (prints an expression's value on the page, e.g. where the lots are). Tests (ground.test.ts): the water never under the deck nor over another stretch of road, a bay on every long waterfront, the river under the whole main span; sea walls wherever there is water, ships and cranes clear of the road; the lots' odds and widths; pylons out in the land, the furniture on the pavements.
  - **The owner's notes on it (2026-12-18)**, fixed with it:
    - *"the streets that go under the freeway always have crosswalks before and after the freeway on both sides, which starts to look same-y"*: each crossroads' markings its own on each side (ground.ts, `fStyle` from where it is and the seed): no crossing (a fifth), a zebra with narrow or wide bars, a ladder, two lines, or a band painted in the accent; at the pavement's edge or set back; 3 or 4.2 m across; a stop line with most crossings and some without; its middle dashed, doubled or bare.
    - *"the off ramps kinda just go off to nothing"*: an exit lands and runs on as a street (freeway-plan.ts, `Exit.street`): turning on a 50 m arc to square away from the road, then straight out for up to 560 m, to the haze; widening from a lane to two over 30 m, its kerbs' inner edges lit as the road's lines, its middle dashed, a street lamp every 30 m either side in turn (freeway.ts, `fw.lamp`). Never within 30 m of the road (on a bend that turns toward it) or 24 m of another exit, and no exit leaves before the last has landed (Blackstar had two crossing). Its line is a path in the city's clearance, so the buildings, the lots and the water keep off it. A test.
    - *"the water looks good, except right along the piers, it's very flicker-y"*: two causes. The mirrors (the water's and the road's) were drawn without anti-aliasing (the page's own picture has it): a thin bright line, a pier's light strips, fell between the mirror's pixels one frame and on them the next. Both mirrors now multisampled (`?rsamples=0` without; about 0.3 ms, inside the bench's noise). And the water's ripples were measured against the direction from the camera: every step of the camera made every ripple anew, and where the measure ran fast they were faded out in odd streaks; now on the water itself, across a wind, moving only with the time, gone to their average where smaller than two pixels. The piers' light strips widened (12 to 20 cm). The road's flicker (phase 8) may be the same missing anti-aliasing: to check by watching.
    - *"the palm trees look decent, but all of the 'fronds' look identical, and not really like fronds"*: four designs (lots.ts, `pk.palm0`-`3`), each a trunk leaning and curving, ringed, and 8 to 12 fronds: a spine arching out and drooping by its age (the young up and short, the old long and hanging), with pairs of leaflets along it, longest in its middle, angled on toward its tip and down into a V; dates under the crown. Each palm a design, a turn and a height of its own.
  - **The bench after the notes:** the worst steady pace Sandstorm 6.16 ms, Children 5.65 (a first run of Children read 7.0 on every row alike, the machine busy; run again).
  - **Left for later:** the tunnel's tiles, ceiling strips and openings; the highway's sound walls; the strip's markets, motels and arcades (their marquees and signs are phase 6's); steam from the vents (particles).
- **Distance rings:**
  - the full kit near the road (to about 300 m);
  - simpler shapes with painted walls in the middle (to about 900 m);
  - the skyline beyond.
- **Load.** Building the city at load stays within the song-load budget, checked with loadtime.mjs. If it grows too slow, chunks get built just ahead of the car.
- **Frame budget.** The world pass aims for 3 ms or less of the 4 ms left, keeping room for the music pass. Every phase is benched with bench-drive.mjs at normal priority with the pane closed.

## 10. Phases

Each phase ends the same way:
- a sheet of captures and a watch in the pane;
- a bench;
- a commit on the owner's yes.

| Phase | What | The owner judges |
|---|---|---|
| 0 | The blast cut to drops (small; first in the order) | a watch |
| 1 | The kit pipeline, 3 styles (glass, Art Deco, megablock: about 30 pieces), the rules, the drawing test, and a gallery page: 40 seeds side by side, an orbit camera, the looks | variety and craft, in the gallery |
| 2 | Into the drive: downtown's front rows, the distance rings, the middle rows; the frame-time risk settled early | a watch, the bench |
| 3 | The freeway itself (deck, pylons, barriers, gantries and exit signs, light towers, ramps, crossing decks), if the owner picks the spine | a watch |
| 4 | The other five styles, the clutter, the landmarks | the gallery, a watch |
| 5 | The districts: props, ground cover, water, and the empty-space pieces (lots, plazas, construction, parks) | a watch per district |
| 6 | Windows and signs: interiors, the word bank, fonts, holograms | captures, a watch |
| 7 | Life: street traffic, the train, aircraft, searchlights | a watch |
| 8 | The lighting pass (below): screen-space reflections, bounced light, the road's reflection steadied | each effect on and off, captures and a watch |

Then section C's music pass (with the signs' music: section 6, and the light the signs throw: phase 8), and the intro and outro.

**For the intro and outro (the owner, 2026-12-18, on phase 7):** *"the "outskirts" at the beginning look terrible now, relative to the rest of the design. and when loading a new song in the player, after it loads up, it seems to zoom through a bunch of the animations in the song before settling at the beginning of the track."* So that work also takes:
- **The outskirts brought up to the city.** The intro's and outro's open land (the causeway, the yards and farms, the pylons, the refinery) was last worked on in phases 4 and 5; the grid, the kit's buildings, the signs and the life have since made the city far richer, and the outskirts now read as unfinished beside it.
- **No fast-forward on load.** After a song loads in the player, the picture runs quickly through moments of the song before settling at its start. To find first: the warm-up that compiles the pipelines (it draws frames from across the song, and may be drawing them to the screen), or the street traffic's 6 s run-up on a jump. The load should show nothing, or the song's own first frame, until it starts. *Found in phase 8:* the warm-up (main.ts, "preparing the city") draws a frame at every section's middle from three cameras (aerial, chase, low) with `drawNow()`, which draws to the page's own canvas, waiting on the GPU after each section: the run through the song is those frames. Drawn to a target off the screen (or the canvas hidden until it is done), the load would show nothing of it.

**The lighting pass (phase 8; the owner, 2026-12-18: *"maybe we can do screen-space reflections and bounced light? we don't want to have things all just a muddled glow though"*, and to do it after phase 7).** No true ray tracing in the browser (WebGPU has no ray-tracing feature; a path tracer builds a picture over seconds), but three (0.187) ships screen-space reflections (SSRNode), bounced light (SSGINode), ambient occlusion (GTAONode), a denoiser and temporal anti-aliasing (TRAANode): rays stepped through the drawn picture's depth, cheap enough live, blind to what is off screen.
- **Why after phase 7.** The light to bounce is mostly the signs' and the windows' (phase 6): tuned before them it would be tuned twice. A clean look can only be judged on the finished city. And the music pass can then make the spill play (a sign's light on the road and the cars pulsing with the song: the city playing the music, not the car).
- **Not a muddled glow.** Bounced light only from strong sources (signs, lit windows, the lamps), over a short reach; reflections only on glossy surfaces (car paint, glass, wet metal), not on every wall; never bounced from the bloom; each effect behind a switch, judged on and off side by side.
- **Where it pays.** The cars' paint and glass (the hero's and the traffic's reflections are a model of the surroundings today, not the scene), the buildings' glass, colour spilled onto the road and the walls beside the signs. Not the road's mirror: it is already exact (the scene drawn again under the road).
- **The road's reflection flickers** (the owner, 2026-12-18: *"the road reflection has a lot of flickering ... when we're working on lighting, we'll want to look into that as well"*). Not a rain effect: the road's shine is the scene drawn again upside down at half the picture's size (city.ts, surfaces: `reflector`, resolutionScale 0.5), blurred (its mip at level 2.5) and streaked up and down, patchy by a puddle noise fixed in the world. The suspects: the half-size picture of a city of thin bright lines shimmers as the camera moves, and the blur is made from that shimmering picture; the mirror's height follows the road under the camera (`planeY`), so on a slope the reflection slides with it. To try: the mirror at full size or drawn with its own anti-aliasing, its blur from a steadier source, the temporal anti-aliasing above.
- **Budget.** Sandstorm plays at about 5.3 ms a frame at 1440p (steady), against 16; the effects at half size are likely a few milliseconds.

## 11. The song picks its city (the owner's idea, to think about)

The owner, 2026-12-17: *"the style of song (or energy, etc) could determine the type or design of environments that it goes through? Something to think about"*.

### Two levels

- **The song picks its city:** which styles, which version of each district, the weather, how dense and how close. It holds for the whole song, as the pace does.
- **The sections pick the district within it,** as today: a verse downtown, a chorus out on the open freeway, a bridge in a tunnel.

### What the song gives us

- **Its family:** the rig's reading of its tags, the same one that picks the band's finishes, the film looks and the screens.
- **Whether it is a rock song.**
- **Its class and energy,** which already set the pace.
- **Its mood and texture tags.**

The library's 81 songs by family:

| Family | Songs | Examples |
|---|---|---|
| night-candle (dark folk-rock, rock) | 17 | Sultans of Swing, Like a Stone, Losing My Religion |
| blood (metal, hard rock) | 16 | Enter Sandman, Hells Bells, Welcome to the Black Parade |
| hot (hip-hop, pop-punk) | 14 | In Da Club, Teenagers, Thnks fr th Mmrs |
| sand (dance, disco) | 12 | Dancing Queen, Hurricane, Midnight Runner |
| dream | 10 | When Doves Cry, Clubbed to Death |
| candle (warm ballads) | 7 | My Immortal, Someone Like You, Yellow |
| uv (electronic) | 5 | Doomsday, Becoming Insane, Blackstar |

### A first sketch of the cities

| Family | Its city |
|---|---|
| uv | **The glass core:** glass towers, retro-futurist landmarks, holograms, clean lines, a clear sky |
| blood | **The industrial port:** refineries and flare stacks, brutalist blocks, steel gantries, container cranes, smog with red warning lights |
| hot | **The megablocks:** huge residential blocks, markets under the freeway, signs stacked thick, courts and lots lit below |
| sand | **The boulevard:** Art Deco, marquees with bulbs, palms, a promenade by the sea, a warm clear night |
| night-candle | **The city's edge:** mid-rise flats, motels, pylons with wires, a long causeway, mist |
| candle | **The old harbour:** Art Deco and low flats, bridges, water, rain-wet streets, warm windows |
| dream | **The bay:** water, long bridges, the skyline across the water, mist, few signs |

**What a city sets:**
- **Styles.** It weights the building styles.
- **District versions.** It picks each district's version: downtown is a glass canyon in the glass core, a brutalist canyon in the port, a Deco avenue on the boulevard.
- **The weather and the light.**

**What else leans on it:**
- **Energy** (the felt speed, decided) sets how dense and how close:
  - a frantic song's buildings press against the freeway, with more foreground pieces passing and signs stacked;
  - a still song's stand back, with open, long views.
- **Mood** sets the weather and the air:
  - melancholic: rain (the rain look's wet road becomes weather, not a separate look);
  - dreamy: mist;
  - dark: smog with red lights;
  - euphoric: clear, with stars and searchlights.
- **Texture** nudges the styles: strings grander (Deco, landmarks), synths glass and neon, acoustic lower and warmer.
- **Rock.** A rock song in a soft family's city (sand, hot, candle) leans grittier, as the band's finishes do.
- **The seed** sometimes picks a neighbouring city (a small share), so two metal songs don't always look alike.

### How it fits the build

- **The rules take a city profile from phase 1:** style weights, district versions, density, weather. Then this idea is a table to tune, not a rebuild.
- **The cities fill in** as their styles and districts arrive (phases 4 and 5), and the weather with phase 5.
- **Not 49 district versions.** Seven cities by seven districts would be too many to build one by one. Most versions are the same district with a different style mix and props. Only a few get their own pieces: the port's refinery, the bay's bridges, the boulevard's promenade.

## 12. Phase 6 in steps, for the grid's city (2026-12-18)

Started after the city grid (docs/DRIVE-GRID-PLAN.md, done), at the owner's word: *"then start on phase 6"*. Sections 5 and 6 above were written for the city as it was: a corridor of buildings along the road. The grid made it a real city, and the owner asked that the phases after it be made for that city: *"we did a lot of work expanding the city in the grid work, so make sure we're taking that into account for the upcoming phases and not just following the plan exactly"*. So the signs go where the grid's views now look:
- down the cross streets (the vista);
- from above (the aerial);
- along every street near the road, not only the road's own frontage.

The far city glows where it is seen. Each step is shown in captures as it lands.

1. **Words, and the signs that hold them, through the grid.**
   - **The words:**
     - a seeded word bank: made-up names, English-like and Japanese-style, with the plain nouns a street's signs say (hotel, bar, noodles, parking), by the district (no real brands, never lyrics);
     - a signed-distance font atlas made at load from the page's fonts, Latin and kana with a few kanji;
     - strokes never thinner than 1.2 px.
   - **On every sign:** boards across, blades down, the roofs' boards.
   - **The signs where the grid's views look:**
     - shopfronts on every street within about 260 m of the road (the strip's thickest, the highway's sheds next to none);
     - blades down the cross streets, the vista's view;
     - a corner building's signs on both its streets;
     - roof boards that read from the aerial.
   - **The grid's streets named:** made-up names on the corner posts at the junctions, so a cross street reads as a street.
   - **The far city:** past the signs' reach, a cheap lit bar or two on the boxes' fronts and tops, so the far grid isn't dead from the aerial and down the vistas.
   - **Drawn the grid's way:** in cells, by distance.
   - **Boards on one wall** kept off each other (the z-fight).
2. **The kit's signs and the gantries.** Words on the strip's panels, blades and rooftop letters (the kit's sign part); made-up place names and exit numbers on the freeway's gantries, the exits named for the grid's streets they join.
3. **Shapes and motion.** Marquees with chasing bulbs, arrows and circles, scrolling tickers, a few buzzing or with a letter out; the strip's crossroads the brightest.
4. **Billboards and the song.**
   - The cover art on the billboards (the rig's cover rules) or abstract loops.
   - The song's title and artist (names only, from the library) where the grid's views end: on a vista lot's face, the building a cross street looks at; on a plaza's screen; on the stadium's.
5. **Holograms.** A few huge ones over the grid's plazas, its landmark blocks and its big junctions, seen from the aerial and down the vistas.
6. **Windows.**
   - Rooms behind the kit's near lit windows (interior mapping: a back wall, a floor, a ceiling light, blinds, now and then a figure).
   - The boxes past 170 m lit the kit's way by their style (offices a floor at a time, flats one by one), so the far grid reads like the near one.

The music on the signs (a countdown into a drop, words tied to the song, the snare's flicker) is the music pass's.

**Step 1, built (2026-12-18).**
- **The words** (rig/src/drive/sign-words.ts, tested in sign-words.test.ts):
  - made-up names from syllables, four to nine capitals;
  - a list of brands they must never come out as, and words they must never hold;
  - plain nouns by the kind of place (strip, downtown, waterfront, highway);
  - Japanese nouns and made-up katakana names: about 40 % of the strip's boards and more of its blades, 10 % by the highway;
  - a board says a name and its noun, a name, or a noun (16 letters at most); a blade a short word set down it (7); a billboard a name.
- **The font** (sign-font.ts): a signed-distance atlas of the glyphs the city's words use, made at load from the page's fonts (Bahnschrift condensed for the Latin, Yu Gothic for the kana and kanji): about 120 glyphs in 40 ms.
  - The words in a table, 16 a row (a city's 1,400 to 4,500 words).
  - The signs' shader draws each letter from the atlas, its mip chosen by how small the sign is, its edge eased out so that a stroke stays about a pixel and a fifth wide, with a soft halo.
  - A sign reads the right way round from behind (a blade, a roof's board).
- **The signs through the grid:**
  - a corner building signs its side on the other street too (a board and a blade);
  - downtown's and the strip's buildings over 20 m carry a board on the roof now and then, for the aerial;
  - past 260 m, a board high on a front now and then (30 % by the district's signs), so the far grid glows down the vistas and from the high shots;
  - boards on one wall each a different depth off it (the z-fight).
- **The streets' names:** a post at a corner of each junction within 320 m of the road, a plate for each of its two streets (made-up names: "KORVEX AVE", "7TH ST"). Where a cross street meets the strip's road at grade, a post at its corner with its name, read from the road. 1,200 to 2,900 plates a song.
- **Cost:** Sandstorm's worst steady frame 7.57 ms (7.0 to 7.3 before; the budget 16). Builds: Sandstorm 1.01 s, Becoming Insane 1.90 s.

**Steps 2 to 6, built (2026-12-18).**
- **The kit's own signs (step 2):**
  - over each of the strip's lit panels, a sign of the city's with a word, just in front of it:
    - a wall's sign a short word (Japanese set down it);
    - a stall's board a short word across;
    - a blade's two faces a word down them;
    - a roof's row of five letters a five-letter word, a letter a block (the blocks now dark, their letters lit);
  - 8,000 of them on Blackstar's strip.
  - **The gantries:** the small sign names the next exit's number and the grid's street it comes down to ("EXIT 25 / LUVAETTE BLVD"), the same name as on that street's corner posts.
- **Shapes and motion (step 3):** the sign's kind decides its shape and motion:
  - the strip's boards: one in five a marquee with a border of warm bulbs chasing round it, one in ten an arrow pointing along it (its word in its shaft), some discs;
  - downtown: tickers across a front, the word scrolling through;
  - elsewhere an arrow or a disc now and then;
  - one sign in nine buzzes (a tired tube, out for a moment at its own uneven pace), one in fourteen has a letter out that sputters back now and then;
  - the strip's corner buildings carry 1.6 times the signs, so its crossroads are the brightest.
- **Billboards and the song (step 4):**
  - a billboard plays a loop of its two colours (bands scrolling, rings running out, chevrons), brighter while the voice sings;
  - one in five shows the song's cover, two-tone in the sign's colours (a light cover as its negative: the rig's rules), once the page has loaded it from the dev server's /cover/<slug>.png; the kit's own roof billboards too;
  - the artist's or the song's name (from the library's title, never a sung word) on a board high on the front of a building a street's view ends on (four in ten of them within 420 m of the road: 16 or 17 a song).
  - **Captures of a song with a cover are deleted after a look (the rig's rule).**
- **Holograms (step 5):**
  - a few huge words floating 22 to 42 m up, two planes crossed, turning slowly, drawn added to the night, with scan lines running up them and a glitch now and then;
  - over the grid's plazas within 520 m of the road, the song's names (artist and song in turn);
  - over the strip's and downtown's avenue junctions within 250 m, made-up names;
  - at most six of each a city (Sandstorm 12).
- **Windows (step 6):** a lit window's room behind its glass (interior mapping):
  - a box the window's bay wide, its floor high and 4 m deep;
  - its back wall, its side walls darker deeper in, its floor, its ceiling with a light in it;
  - one room in four with blinds down over the top of the glass, one in seven with someone standing at the back;
  - near only (it fades to the plain lit pane by 260 m), on walls only.
  - The far boxes (past 170 m) had their windows lit one by one at random; half of them are now lit a floor at a time, as the kit's offices are, so the far grid reads like the near one.
- **Cost, all six steps:** worst steady frame Sandstorm 8.02 ms, Blackstar 7.07, Children 7.35 (the budget 16; Sandstorm 7.0 to 7.3 before phase 6). Builds: Sandstorm 1.0 s, Blackstar 1.26 s, Becoming Insane 1.9 s.
- **To watch for:** whether the signs read as too busy on the strip; the holograms' size and brightness; the rooms behind the windows on the kit's corner pieces (their glass faces another way than the room assumes).

**What the grid changes for phases 7 and 8.**
- **Phase 7, life:** the traffic drives the grid's streets (streets-plan.ts's links and lanes, stopping at the signals) rather than lights along painted lines. People walk the pavements near the furniture and wait at the strip's crossings. Trains run the rail yards' tracks and the rail seams, and boats cross the bay and the river.
- **Phase 8, lighting:** the signs' and windows' light spills onto the grid's streets as well as the road.

## 13. Phase 7 in steps, for the grid's city (2026-12-18)

Section 7 planned life as a few shader tricks on a city of rows: "traffic on the streets below (pairs of headlights flowing along the street lines)", a train now and then, lights in the sky, searchlights, steam. The grid changed what there is to bring to life (the owner, 2026-12-18: *"we did a lot of work expanding the city in the grid work, so make sure we're taking that into account for the upcoming phases and not just following the plan exactly"*):
- **Real streets.** Links between junctions, each junction's arms, avenues of four lanes, signals at the avenues' junctions, the strip's cross streets meeting the road at grade, the joined exits' streets. Traffic can drive them as traffic does (keeping right, turning, stopping at the lights, queuing) instead of lights painted along lines.
- **Views down the streets.** The cross-street shot and the aerial look along and over the grid, so its traffic is in the picture for whole shots, not glimpsed.
- **Pavements with furniture near the road,** plazas with their holograms, a market, parks: places for people.
- **Rail seams and rail yards,** canals, the bay and the river, the port: places for trains and boats.

The steps:
1. **Traffic on the grid's streets.** A population of cars kept around the camera, driving the grid's lanes: keeping right (an avenue two lanes each way), straight on or turning at the junctions, following one another, stopping at red and queuing. New cars come in only out of sight (beyond the haze, or outside the picture), and cars leave out of sight, so none appears or vanishes in view. Near the camera the seven traffic models with their variants; far off, cheaper: the lamps (and the synth look's streaks). Its cost settled early by the bench.
2. **Signals that change.** The avenues' signals cycle, each junction its own offset, and the cars obey the same clock. Where a cross street meets the road at grade, the road's light turns green a couple of seconds before the car crosses on its downbeat (as the old crossroads did), and the cross street's traffic has stopped for it: from the road you see the cross traffic flowing, then halting as the light turns, the car passing on the beat. Cross traffic also stops for the road's other cars.
3. **People.** Walkers on the pavements near the road (the strip the busiest, downtown next, the highway's yards next to none), standing at the strip's corners while the road has green and crossing when it turns, gathered in the plazas and the market. Dark figures with a rim of the section's colour and a phone's glow here and there, drawn in one instanced mesh, their walk in the shader.
4. **Trains.** A commuter train with lit windows along the rail seams now and then, each way; a shunting engine moving wagons in the rail yards.
5. **Boats.** Boats with running lights crossing the bay and the river, a lit ferry now and then, slow barges on the canals.
6. **The sky and the searchlights.** Aircraft with blinking lights crossing high, one on its approach with its landing light; a helicopter over downtown with its spotlight on the streets; drones. Searchlights sweeping the sky from the stadium, the towers and the strip.
7. **Steam.** From manholes and vents on the strip's and downtown's streets near the road, lit by the lamps and signs; from the refinery's stacks and some roofs.

Each step behind a switch (`?life=` lists them), measured on and off; the budget 16 ms at 1440p, today's worst steady frame 8 ms. The music pass, later, can make the life play (the signals changing on the bars, the crowd on the pavements jumping on a drop, searchlights on the beat); here it only moves.

### What was built (2026-12-18)

All seven steps, each its own file and its own switch: `?life=0` turns the whole of it off, `?lifeoff=` names parts (`cars`, `people`, `trains` (the trains and the boats), `sky`, `steam`). Everything but the street cars is a function of the time: no simulation, the same picture whenever the song is jumped to.

1. **Traffic** (`life-plan.ts` plans the lanes, `life.ts` drives them). Each link of the grid a lane each way (an avenue two), cars on them by the district (the strip the busiest, the outskirts none), the ways on at each junction weighted straight, right, left. Cars follow by the intelligent driver model: the car ahead, the first car on the next lane, the stop line at red or at amber with room to stop; they slow into turns and take them on a curve. New cars come in only where the camera cannot see them (outside the picture, or in the haze's last 48 m) and leave the same way; a jump in time or the camera fills the streets afresh and runs them 6 s before the picture. Near the camera (170 m) the seven traffic models with their variants, to 380 m lit boxes with their lamps, beyond that a flow of headlight and tail-light streaks drawn by the shader along every living lane to the grid's edge. Sandstorm: about 490 cars near, 9 700 streaks, 650 lane-km, 809 signalled junctions; the lanes planned in 11 ms.
2. **Signals** (`city.ts`'s lamps, kinds 4 and 5). The avenues' junctions cycle (11 s green, 2.5 amber, 1 all red; each junction its own offset), the cross axis half a cycle on; the cars and the lamps read the same clock. Where a strip's cross street meets the road at grade, the road's lamp turns green 2 s before the car crosses, and the cross street is stopped from 6 s before to 4 s after, and for each of the road's own cars passing within 180 m of the drive's car; flowing more than a third of the song (the test).
3. **People** (`people-plan.ts`, `people.ts`). Walkers round the blocks within 170 m of the road (one each 7 m of pavement on the strip, 10 downtown, 14 on the waterfront), each at its own pace, pausing now and then; standers in the plazas and the market; at each crossing at grade a knot of people either side of the cross street, waiting at the road's kerb while the road has green and crossing, one way then the other, while its cross traffic goes (the test: never in the road while it is green). Rounded figures (capsules and a head), legs and arms swinging in the shader, dark cloth with a rim of the section's colour and a phone's glow on some; up to 3 000 drawn within 210 m. The bug found on the way: a material's position replaces the instance's matrix, so every figure was drawn at the world's origin; they are placed from their own attribute now (the steam and the sky's lights the same).
4. **Trains** (`movers.ts`). Each of the grid's rail streets with its twin across the road a line through it, a train each way every 80 to 140 s, 4 to 6 cars, windows lit, a lit cab; a line to the road alone a terminus, its train running in, standing 20 s and backing out. A shunting engine and two flat wagons up and down each rail yard's longest track. Few songs have rail streets (Get Lucky two); most have yards.
5. **Boats** (`movers.ts`). On each bay over 140 m wide, loops (one each 900 m of it) out past the piers' ends (the piers reach 42 % of a bay's width, at most 85 m) and short of the far bank's port, a boat each 900 m of loop, one in five a big ferry; on the river, three on a loop within 900 m of the bridge, one a barge; barges on the canals. A pointed hull with its gunwale lit, a cabin with lit windows, a masthead light and red and green running lights.
6. **The sky** (`skylife.ts`). Six aircraft crossing 450 to 900 m up (wingtip lights, a white strobe's double flash, a red beacon); a stream of airliners coming down to an airport 9 km out, 75 s apart, each a bright landing light; a helicopter circling low over each stretch of downtown, its thin beam sweeping the road's deck ahead and behind, a pool of light where it lands; a hover of 24 drones over each stretch of the strip, a slow ripple in the section's colours; searchlights: a pair at each strip's middle, four on the stadium's roof, two turning like a lighthouse's from the tallest tower's top. The lights never smaller than a few pixels and fading slowly (they are over the haze); the beams fading with the haze, a little slower than the city.
7. **Steam** (`steam.ts`). Manholes in the grid's streets near the road on the strip and downtown (one each 85 m at a chance of 0.3), vents in the strip's road itself the car drives through (each 120 to 240 m), the refinery's columns' tops; each plume seven soft puffs rising, growing and thinning, pale with a little of the section's colour, its edge broken by noise; drawn within 260 m (the refinery's 1.5 km).

Cost (2026-12-18, 1440p, each song twice with the life on and twice with `?life=0`, alternated): the steady frame on average 0.2 to 0.5 ms more (Sandstorm 6.43 against 6.22, Get Lucky 7.40 against 6.94, Children 6.24 against 5.88), the page's own work 0.5 to 0.7 ms more, about 35 draws more; the worst steady frame 11.5 ms (Sandstorm, against 9.5 off; the runs' own spread is as wide), under the 16 ms budget. The build 40 to 90 ms more: Sandstorm 1.33 s (1.29 off), Get Lucky 1.55 (1.51), Children 1.50 (1.41), Becoming Insane 2.43 (2.35, the largest city: most songs under the 2 s goal). Tests: life.test.ts, seven (the lanes, the signals, the crossings at grade, the people never in the road while it is green, the steam only on the strip and downtown, the movers' paths); the drive suite 81.

To watch:
- The street cars' light trails in the outlined looks: a long red streak behind a turning car can cross the road.
- The aircraft are small: at 5 km a few pixels. They are seen in the open views (the bay, the river, the highway) and hidden in downtown's canyons, as they should be.
- The helicopter is over the road but above the chase camera's picture: its beam and the pool are what the chase sees.
- Steam is subtle by design; the strip's road vents are where it shows.

## 14. Phase 8, the lighting pass (2026-12-18)

Fitted to what the city is now (the owner's direction, 2026-12-18: the grid made the city far bigger than the plan's, so a phase is fitted to it, not followed to the letter). The city is drawn unlit: every surface is its own colour already lit (`MeshBasicNodeMaterial` throughout), most walls near black, the light in the lines, the windows, the signs and the lamps. Three of the plan's four items were tried against that, each behind a switch and judged on and off.

### The road's flicker: the calm mirror (on)

Measured first, frame by frame as the page plays (`STEPS=prefix:t0:n[:shot]` in bench-drive.mjs, `__drive.steps`: the song stepped a 60th of a second at a time, each frame saved), the flicker as each pixel's departure from the average of the frames either side of it (scratchpad flicker.py), on the road's part of the picture. Sandstorm's waterfront chase (118.4 s): 14.7 as it was, 6.0 with the road's mirror off (`?wet=0`): the mirror was most of it. Downtown (51 s) the mirror is a smaller share: the near walls' lines rushing past are most of it there.

What the flicker is: the mirror is a picture of a city of thin bright lines at half the picture's size, read through a blurred mip. As the camera moves a line falls between the mirror's pixels on one frame and on them the next, and a small light crossing the mip's coarse texels steps in brightness. Ruled out: the mirror at full size (`?rscale=1`: 15.9, no better), the ripple near the car (`?rwob=0`: no change), three's temporal anti-aliasing (TRAA, `?aa=traa` while it was tried: 17.0, no better, and it would ghost the traffic, whose motion it cannot see; taken out). A coarser mip helped a little (`?rlod=3.5`: 13.0) at the cost of a blurrier road.

Built: **the calm mirror** (city.ts `calmMirror`). Each frame the mirror's fresh picture is blended into the last ones (40 % new, `?rcalm=` to change, 1 for the mirror as it was), and the road reads the blend; the blend builds the mips the road reads, so the mirror's own are no longer made. A cut, a jump or a resize starts it fresh (the camera moved over 6 m or turned over 10° in a frame), so a cut never carries the last shot's reflection. It is not reprojected: over the two or three frames the blend reaches, the reflection's own motion is a smear along it, as a wet road's is. The water's mirror (ground.ts) is calmed the same way.

| Where (Sandstorm) | As it was | Calm |
|---|---|---|
| Waterfront chase, the road | 14.7 | 8.7 |
| Downtown chase, the road | 30.8 | 26.9 |
| Waterfront low, the road | 16.6 | 14.5 |
| Waterfront flyby, the road | 3.0 | 2.2 |
| Waterfront high, the far water | 16.3 | 13.5 |

On the waterfront about 70 % of the mirror's own flicker is gone (14.7 to 8.7, against 6.0 with no mirror at all). Stills from the chase, low, flyby and high cameras look the same as before, a little softer; no trails behind the cars. (Two bugs on the way: the blend read its own last copy on both its inputs, a texture swapped each frame bound to the same picture twice, so the road showed one frozen picture turned over each frame; and the camera read after the mirror's own drawing was the mirror's camera, so the history was kept for the wrong one.)

### Screen-space reflections (taken out)

Tried behind a switch: the picture's pass wrote each pixel's normal and gloss beside its colour, and three's SSRNode traced the reflections, only on what was glossy (each glossy material carrying its gloss as a node of its own, the pass asking the material being drawn for it: three's own per-material outputs, `mrtNode`, would have left the mirrors' pictures, drawn without the pass's outputs, with nothing but the gloss in them). Glossy: the buildings' dark glass (a little head on, most at a glance; a lit window none) and the traffic's paint and glass. The reflection added to the picture after the speed blur (the pass writes it already weighted; its fourth channel is the hit's distance, not a weight).

Taken out: at the picture's own size it hardly showed (the owner, 2026-12-18: *"i turned on SSR and i can't really tell the difference"*), and close up, where it did, it was wrong: on the traffic's flat facets the reflection broke into shards along each facet, and on the glass, the street's far side half off the picture, it showed broken columns of the building opposite; full size or half, with the pass's refinement or without, a little roughness or none. If the cars' reflections are taken up again: the model of the city the hero's paint reflects (car.ts: the sky, the road, the lamps, the street's walls by district) given to the traffic's paint, steady and cheap.

### Bounced light (taken out)

Three's SSGINode (with its spatial denoiser; its filtering in time wants the temporal anti-aliasing) gave a near white everywhere, the sky too: it wants a lit picture with the surfaces' own colours beside it, and this one is drawn already lit, its walls near black. Not worth rebuilding the city's shading for. If light spilled onto the walls and the road is wanted (a sign's colour on its wall, a shop's on its pavement, the traffic's headlights on the road ahead), it is drawn as the lamps' pools are: by the things that cast it, where they are.

### Ambient occlusion

Not tried: the walls it would darken are near black already, and darkening what glows would dim the neon.

### Cost

The calm mirror is a copy of each mirror's picture a frame, blended, at the mirror's size (half the picture's for the road, 0.4 for the water). Benched at 1440p (`--normal`, the machine idle), the mean of the steady frame over every bench point, the calm mirror on against the mirror as it was (`?rcalm=1`):

| Song | Calm | As it was | Worst steady, calm |
|---|---|---|---|
| Sandstorm | 6.72, 6.77 ms | 6.66, 5.37 ms | 9.46, 11.12 ms |
| Get Lucky | 5.87 ms | 5.78 ms | 9.06 ms |
| Children | 5.06 ms | 4.98 ms | 7.87 ms |

About 0.1 ms a frame (Sandstorm's second run without it read low, the noise between runs larger than the cost). The draws the same.

## 15. The intro and the outro (2026-12-18)

The owner's four answers, all the recommended ones: the opening *"Fade up on a wide"*, the title *"A sign in the world"*, the ending *"Drive off, fade out"*, the outskirts *"Real land, grid far off"*; and the two notes of phase 7 (the outskirts beside the city, the run through the song on load). Fitted to what the grid built: the outskirts are the one district the grid leaves alone (the grid plan: *"No grid"* there), so they got land and places of their own rather than the city's rows.

### The load (main.ts)

The warm-up's frames (a frame at every section's middle from three cameras, to compile the pipelines) went to the page's canvas: the run through the song on every load. The canvas is now hidden while they draw and shown with the loop's first frame (Get Lucky: hidden through "preparing the city", shown at 3.2 s). A song picked in the player reloads the page, so this covers changing songs too.

### The song's first and last sound (route.ts `soundSpan`)

Taken from the map's loudness (every 0.1 s): the first and last moment within SOUND_LU (30 LU) of the song's own loudness; the grid's first and last bar where a map has none. Not the bars: Children's pad sounds from its first moment and its grid starts 29.8 s in (its first sound 0.0 s, its last 400.9; Sandstorm 0.4 and 223.1; Someone Like You 0.3 and 279.3).

### The opening (route.ts `bookends`, main.ts's camera)

- **Black, then a fade up** on the first sound over FADE_IN (still 5 s, slow 4, mid 3, fast 2, frantic 1.5): a uniform on the post chain's output, grain and all (`?fade=0` none).
- **One shot, `open`, to the first phrase** OPEN_MIN to OPEN_MAX (8 to 20 s) after the first sound (a major phrase if there is one; else the bar nearest 12 s in), the shot the planner had in force picked up after it.
- **The camera planted beside the road**, on the car's side 4.5 m past the road's edge (in the built districts 1.9 m, over the pavement: the fronts stand 12.5 m out; In Da Club and the Vagrant Story opening start downtown) and 6 m up, midway between two lamps, where the car passes about OPEN_PASS (0.6) of the way through the shot: it looks back down the road at the car's lights coming out of the dark, the lens tight (26°) while the car is far, widening to 50° as it passes, and turns to follow it on toward the city. Tried and dropped: across the road (the far barrier's lit band filled the picture and hid the car) and 3 m up (the barrier hid it).
- **No car overtaken** in the opening or for OPEN_CLEAR (6 s) after: the camera looks down the car's lane.
- **None where a tunnel is** on that stretch of road, nor in a song too short for both ends.

### The title (city.ts, the title gantry)

A sign hung over the road from a truss on two posts, TITLE_AHEAD (55 m) past the opening's camera: the song's cover on a square of it (a sign kind of its own, 10: a billboard always showing the cover, the loop of its colours where there is none), the song's name and the artist's in neon beside it, from the library (never a sung word); no names, none. The car drives away from the camera and under it. The near side's lamps and the gates are left out from the camera to it (their posts cut through CHILDREN). First tried as a board beside the road 130 m on: small and lost against a building.

### The close (route.ts `bookends`, main.ts's camera)

From the last phrase CLOSE_MAX to CLOSE_MIN (20 to 8 s) before the last sound, one shot, `close`: the camera 8.5 m behind the car and at its speed, letting it go: slowing evenly to a stop over 3 to 6 s (`closeSlow`, two fifths of the shot) while the car pulls away, then craning up 30 m by the last sound, its look following the car down the road and easing off 260 m on, the car driving on toward the horizon (the striped sun where it is ahead). It rises through whatever is over the road, so it stops at the nearest spot within 14 m clear of the gates (4 m either way), the gantries, the crossing decks and skybridges and the strip's strings of bulbs (city.ts `overheads`). (At first it stood where the cut found it: the car a speck two seconds on.) No car is overtaken in it or for 8 s before (CLOSE_CLEAR): one just passed drove through the picture by the camera; the fade to black over FADE_OUT (still 7 s down to frantic 3) ending on the last sound. Both shots are in the camera menu (held: a new opening every 12 s, the car passing 7 s in).

### The outskirts' land (ground.ts `buildLand`)

Where the city is not built, beside the road from the pavement's edge out to LAND_FAR (420 m), short of the water and a bend's fold: scrub on the verge out to FIELDS (24 m), its tufts catching the sky's light; then fields in strips FIELD_BAND (85 m) across and about FIELD_LEN (130 m) along, each its own (rows along the road or across it, an orchard's trees, ploughed earth, pasture) in a tone of its own; hedges between them with gaps; now and then a dirt track out from the verge with its ruts. The rows and the trees catch a cool sky light with a little of the horizon's colour, dimmer far off; far off only the fields' tones are left. The synth's grid comes back in over LAND_GRID (260 to 420 m), and the plain ground's grid past it, so the horizon keeps the synthwave floor. The synth's look only (`?groundoff=land` the grid as before). At first the land was as dark as the ground (0.008): invisible under the haze; the rows and tracks were brought up to read.

### The outskirts' places (places.ts)

The outskirts' rows of the city's buildings, standing about in the fields, and its skyline towers 150 to 630 m out, are gone where the land is; in their place, along each stretch, places with open land between (PLACE_GAP, 50 to 200 m), each on a side of its own, never the kind of either of the last two:
- **a motel:** two floors of rooms facing the road (the walkway and its rail, each room's door and lamp, some windows lit, warm), its sign on a post by the road (MOTEL down a blade, VACANCY or NO VACANCY under it);
- **a truck stop:** the lots' gas station (lots.ts) and a diner beside it (its glass lit, DINER or EAT on its roof);
- **warehouses:** two or three sheds, their docks lit, an access lane out to them from the road;
- **a farm:** the house (its ground floor lit, a lamp by the door), a barn, a silo or two, its lane;
- **an oil field:** pumpjacks scattered over the fields;
- **a wind farm:** along most stretches 500 m long, a line of turbines 230 to 320 m out, all facing one wind, the red lights on top blinking (the kit's beacons).

Where the opening's camera stands, a motel or a truck stop FOCUS_BACK (190 m) before it, in what it looks back at. Planned before the city (its clearance keeps out of them, as of the pylons and the refinery); drawn as the buildings are; their words the city's signs. The synth's look only (`?groundoff=places` the rows as before).

### Cost

Benched at 1440p (`--normal`, the machine idle), the steady frame over every bench point, and in the outskirts alone; the land and the places on against off (`?groundoff=land,places`: the old rows and grid):

| Song | Mean | Worst | Outskirts, mean | Without the land and places: mean, outskirts mean |
|---|---|---|---|---|
| Sandstorm | 5.44 ms | 8.41 ms | 4.28 ms | 5.34, 4.46 ms |
| Children | 4.79 ms | 7.88 ms | 3.29 ms | 4.98, 3.77 ms |
| Get Lucky | 5.56 ms | 8.68 ms | 4.06 ms | |

No cost: the land's pixels are paid for by the buildings it replaced. The load as before (Sandstorm 1.1 s, Children 1.3 s, Becoming Insane 2.1 s). The drive's tests 83 of 83 (the opening and the close in every song, the places).

### Left for the music pass

The pumpjacks nodding and the turbines turning (static now), the beacons blinking on the beat (on their own clock now), the land's rows lit by the kick as the grid was (the blast still crosses it).

## Decisions (the owner, 2026-12-17: *"go with your recommendations"*)

1. **The freeway as the spine** (section 1). Yes.
2. **The style mix by the song's tags,** as the wardrobe does. Yes, and widened by the owner into section 11: the song picks its whole city.
3. **Landmarks at the big moments.** Yes.
4. **Exit signs naming the districts,** with made-up names from the seed. Yes.
5. **The sky held in its own range,** so a green song colour doesn't turn it olive (review item 15's leftover). Yes.

## Risks

- **Frame time** is the main one. The distance rings and the drawing test come early, in phases 1 and 2.
- **Load time** with thousands of pieces. The fallback is building chunks just ahead of the car.
- **Line noise** in the synth look. The fix is authored lines with a bright and a dim set.
- **Sameness.** The gallery is the check: styles keep coming until it passes.
- **Download size.** The kit is simple geometry with no textures, kept to a few MB.
