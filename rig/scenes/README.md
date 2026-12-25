# Scene files

A scene is the rig's layout as data: the house and stage geometry, the set pieces, the fixture **clusters** with
their **jobs**, the aim families, the camera presets. `rig/scenes/<name>.json`, schema `rig-scene-0.1`, loaded by
[src/scene-loader.ts](../src/scene-loader.ts) into the containers of [src/rig.ts](../src/rig.ts) (`PAIRS`,
`HEADS`, `CLUSTERS`, `LANE_PAIRS`, `STAGE`, `CAMERA_PRESETS`, ...), which declares no fixture itself. The design
behind it is [docs/RIG-DESIGN.md](../../docs/RIG-DESIGN.md): clusters are the unit, mirrored pairs are exact by
construction, the planner names clusters and jobs, never positions.

| scene | what | heads |
|---|---|---|
| [house.json](house.json) | **the house rig** of docs/RIG-DESIGN.md: an arena 48 x 40 x 18 m around the spike's stage, 96 heads in twelve clusters (72 spots, 16 beams, 8 washes), 14 strobe cells and 8 blinder units in four more, 25 laser projectors in six clusters (40 in nine with the laser bar and, since 2026-11-10, the centre truss's row and the side pillars' pair), the crowd mass, scenic covers over the house trusses, three focus points in the air, the LED wall at 16 pixels per metre; [the house section below](#house) | 143 |
| [default.json](default.json) | the engine spike's rig: 7 spot clusters of 7, 8 washes, 8 lasers in 4 room positions, the 28 m portal, the LED wall, a house truss | 65 |
| [showcase.json](showcase.json) | the default rig plus eleven more laser projectors in four room positions (portal top, deep overhead, low side walls, FOH): the showcase tour's scene, 19 lasers | 76 |
| [club.json](club.json) | a small room: a 15 m portal, an LED triangle for the wall, lasers on the apron floor and the side walls | 20 |

`npm run dev` plays `default` with the planner's sheet for One (`maps/one.cues.json` on the grid of `maps/one.json`;
`?track=<slug>` another track); `?scene=house` the house rig, `?scene=club` the club; `?sheet=<name>` plays a
hand-written sheet (`rig/cues/<name>.json`) instead, on the grid it was keyed to (`?scene=house&sheet=one-heavy-house`
the house's hand-written show, `&sheet=showcase-house` its tour). The scene's `sheet` field names the hand-written
sheet written for it, for the reader; the default show is the planner's. The bench takes `SCENE=`, `TRACK=` and
`SHEET=` (`rig/README.md`). The loader validates the file field by field and refuses it with an error naming the
cluster and the field (`scene "club": cluster "truss" members[1].pos: a pair member is the left member (x < 0; the
right is its mirror), got x = 10`). `npm test` holds `default.json` against the rig's old literals, pair by pair.

## Units and axes

The code's own, unchanged: **metres** and **degrees**. **+x** is to the audience's right (the camera stands at
+z and looks toward -z), **+y** is up, **+z** is toward the house. The origin is on the stage floor at the portal
line (z = 0); the apron edge is at `stage.apronZ`, the LED wall upstage at negative z. The **left member** of a
mirrored pair has **x < 0** (the audience's left); its right member is generated at (-x, y, z) with the mirrored
frame. **Pan** is positive **inward** (toward the centre axis) for every head, whichever side it hangs on, so one
value drives a pair symmetrically. **Tilt** 0 is along the mount's pan axis (straight up for a standing head,
straight down for a hanging one), tilt 90 is along the mount's `fwd`.

## The file

```jsonc
{
  "schema": "rig-scene-0.1",
  "name": "club",                      // the scene's name (messages, the overlay, the bench's file names)
  "sheet": "one-heavy-club",           // optional: the hand-written cue sheet written for this scene (?sheet=<name>)
  "notes": "...",                      // optional, free text
  "stage": { ... },                    // the occluders the beams and the haze know
  "pieces": [ ... ],                   // set pieces: floor, lip, trusses, LED wall or triangle
  "classes": { ... },                  // optional per-class overrides of slew and beam
  "jobs": { ... },                     // the aim family of each job this house offers
  "cameras": { ... },                  // camera presets by name; "wide" is required
  "roles": { ... },                    // optional: the planner's roles on this scene's clusters
  "cast": { ... },                     // optional: the show library's roles on this scene's clusters, in order
  "clusters": [ ... ]                  // the fixtures
}
```

Unknown fields anywhere are errors (a typo never silently does nothing).

### `stage`

The two analytic occluders of the froxel pass and the beam clipping, plus the apron line. Nothing scatters below
the floor or behind the wall's rectangle; a beam stops where it meets them (a beam aimed over the wall or past
its edge keeps going: there is sky above the portal).

| field | meaning |
|---|---|
| `floorY` | the floor plane (m); the floor piece is drawn there too |
| `apronZ` | the apron line (m), for reference and the lip piece |
| `wall` | `{ z, halfWidth, bottom, top }`: the LED wall's rectangle in the plane z, or **`null`** for no wall |

The occluder is independent of the set pieces: the `led-wall` piece carries the same four numbers again for its
mesh, and a scene with an `led-triangle` gives the triangle's **inscribed** rectangle here (the club does), so beams
through the triangle's corners pass behind it and the composite hides them by depth. A per-piece occluder shape is
an engine change (it lives in [src/volumetrics.ts](../src/volumetrics.ts)), not a scene field.

### `pieces`

A small library of set-piece types, each placed by its own numbers (the engine draws them with a dim hemisphere
light only; the floor is also lit by the fog's light buffer so beams and their floor hits agree).

| type | fields | draws |
|---|---|---|
| `floor` | `size: [width, depth]`, `centre: [x, z]` (default `[0, 0]`) | the floor plane at `stage.floorY` |
| `lip` | `width`, `z` | a 0.25 m high, 0.3 m deep lip along the apron line at `z` (the deck reads as a deck) |
| `truss` | `axis: "x" \| "y" \| "z"`, `length`, `at: [x, y, z]`, `size` (0.5), `pitch` (1.0) | a lattice truss centred at `at`, running along `axis` |
| `led-wall` | `z`, `halfWidth`, `bottom`, `top`, `pitch` (LEDs per metre, 4) | the LED wall: the procedural programme or the cue sheet's wall programme on the rectangle (`rig/README.md`, "The wall as a display and a light"), a dark frame behind it; the house asks for `pitch` 16 so a two-line title reads |
| `led-triangle` | `z`, `halfWidth`, `bottom`, `top`, `pitch` | an LED triangle: base from -halfWidth to halfWidth at `bottom`, apex at `top` |
| `crowd` | `halfWidth`, `from`, `to` (z), `height`, `variation` (0.3), `cell` (0.8), `style` (`"figures"`), `seed` (7) | the crowd over the house floor, one per scene: by default a sea of people (`style` `"figures"`, since 2026-11-11: about 3800 instanced low-poly figures, src/crowd.ts, placed by `seed` over the footprint); `style` `"lumps"` the old mass, a dark lumpy surface `height` m up with +-`variation` of two-octave value noise at `cell` m, skirted to the floor on all four sides (the page's `?crowd=lumps` shows it for comparing) |
| `panel` | `at: [x, y, z]`, `width`, `height`, `tilt` (deg, 0), `colour` (hex, `#3a3430`), `glow` (0.15) | a scenic cover: a flat panel facing the house (+z), its top tilted back toward -z by `tilt`, in its print colour, lit by the beams that hit it and faintly from within |

The LED surfaces share the cue sheet's `wall` channels (intensity, colour, pattern, programme, light) at the
spike's pitch of four LEDs per metre unless the piece gives a `pitch`. The floor, the crowd and the panels are lit by the same light buffer the fog reads (the
crowd's figures at their own albedos, mostly dark clothes from 0.05, a few light shirts to 0.37, each figure in its own
colours since 2026-11-20 ([rig/README.md](../README.md), "The crowd in colour, people in its near rows"); the old mass at 0.08;
the panels at 0.35), so a wash or a floor hit on them agrees with its beam. **The crowd is also an occluder.** For the
haze, the loader makes its box (|x| < halfWidth, from < z < to, floor < y < top) the third analytic occluder beside the
floor and the wall: nothing scatters inside it, and the froxel kernel is compiled with the test only for a scene that
has a crowd (the default's kernel is unchanged). The box top is the figures' mean shoulder height (1.46 m in the house;
the old mass's mean height, `height`): the heads above it catch the glow, which is what makes beams over the heads read.
For a beam, the crowd is what is drawn: a beam stops on the figure it meets, as the vertex shader moves it that frame,
or on the floor between them (a landing in the crowd all the same; the old mass: on its lumps or on the skirt where it
enters an edge below them), and lands there visibly, as a dot with the people around it lit in its colour; in a scene
with a crowd the laser cores are also hidden behind the scene's solid things ([rig/README.md](../README.md), "Lasers
land on the crowd" and "The crowd as a sea of people"). The placement is seeded and the old mass's heights hashed, so
captures repeat; the drawn figures and the beams' stop are one model (src/crowd.ts), as the old mesh and its stop read
one grid (rig.ts `crowdField`). Nobody stands within a metre of a camera preset held in the crowd (inside the footprint
and under 3.2 m: the `crowd` and `low` cameras), and a figure whose head comes within 0.9 m of the lens is not drawn.
On the drops three in ten raise their hands (rig/README.md, "The arms"); the page's `?arms=0` keeps them down. The LED wall lights the haze through the `wall`
action's `light` (its mean colour as three wide cones in front of the wall plane), not through a piece.

### `classes` (optional)

Per-class overrides of the tables in [src/rig.ts](../src/rig.ts), merged over the code's defaults field by
field; a scene that omits the block gets the defaults, and loading another scene resets them first.

```jsonc
"classes": { "spot": { "slew": { "pan": 200, "tilt": 160, "zoom": 40, "accelTime": 0.25 }, "beam": { "minAngle": 6, "maxAngle": 30, "edge": 0.75, "power": 1.0 } } }
```

| class | slew pan / tilt / zoom (deg/s), accel (s) | beam min / max angle (deg), edge, power |
|---|---|---|
| `spot` | 200 / 160 / 40, 0.25 | 6 / 30, 0.75, 1.0 |
| `beam` | 300 / 240 / 80, 0.18 | 2 / 4, 0.9, 1.2 |
| `wash` | 120 / 100 / 30, 0.35 | 40 / 60, 0.35, 3.0 |
| `laser` | 1500 / 1500 / 1500, 0.02 | 0 / 60, 1, 0 (lasers are cylinders, not cones) |
| `strobe` | 120 / 100 / 30, 0.35 | 10 / 10, 0.6, 2.5 |
| `blinder` | 120 / 100 / 30, 0.35 | 70 / 70, 0.3, 4.0 |

The classes are `spot`, `beam`, `wash`, `laser`, `strobe` and `blinder`. `beam` is the design doc's narrow sharp shaft (the white lines
of `floor-fans-red-white`): a cone light to the haze like a spot, so it goes through the same froxel gather, the
same per-tile cull, the same floor lighting and the same cone-mesh fallback, but 2 to 4 degrees wide with a hard
edge (0.9 of the cone is core; the froxel pass still softens the last two columns) at 1.2 of a spot's power, which
per steradian is about thirteen times a 10 degree spot: a thin bright shaft that reads over the spots without carrying
their total light. Its yoke is faster than a spot's (a small light head), its home zoom is 3 degrees. `strobe`
and `blinder` are the show language's two fixtures (docs/SHOW-LANGUAGE.md section 6): a strobe cell is a 10 degree
white beam at 2.5 of a spot's power (per steradian two and a half spots, for the instant it is on; the `strobe`
action's `level` lights it, nothing else does unless a sheet says so), a blinder a 70 degree warm cone at 4 of a
spot's power (per steradian a twelfth of a 10 degree spot over forty-seven times the solid angle: a wall of light,
not a beam). Both are cone lights in the froxel pass after the washes, through the per-tile cull, and both are
fixed units in practice: they take a wash's slew, and the `blinder` job is how a sheet points them at the camera.
Their home tilts face the house.

### `jobs`

The aim family behind each job name this house offers (the design doc's five: `at-stage`, `over-crowd`, `sky`,
`cross-room`, `floor`), and its **focus points** as `"focus:<name>": { "point": [x, y, z] }` (the show language's
`focus` job: heads and fans from several mounts converging on a point in the air; a cue asks for `focus:<name>`,
and a cluster that lists `focus` may be asked for any of them). The `blinder` job takes no family here: it aims at
the active camera's position. A family is one of:

| form | meaning |
|---|---|
| `{ "point": [x, y, z] }` | the beams **converge** on the point from wherever each head hangs |
| `{ "direction": [x, y, z] }` | the beams run **parallel** along the direction |

Both are given for the **left** member of a pair; the right member aims at the mirror image (x negated) from the
same pan and tilt, exact by construction. A point on the axis (x = 0) is the same point for both. A cluster may
list only jobs that have a family: the scene's here, or the cluster's own in its `families` block (below), which
wins for that cluster (the house's back truss runs `over-crowd` toward the stage because the house point lies
beneath it; its floor lasers' `cross-room` rises across the deck where the level one would run into the floor).

### `cameras`

`{ "<name>": { "pos": [x, y, z], "look": [x, y, z], "fov": 48 } }`. The cue sheet's `camera` cues name them
(`preset`), the number keys 1/2/3/4 force `wide`/`mid`/`low`/`crowd`, and the bench's captures name `crowd`.
`wide` is required: a show starts on it. A creep's explicit `to`/`look` coordinates stay the sheet's business.
The house adds `aerial` and `side` (the design doc's five; cued since 2026-11-16, taking turns with `mid`: the taste
rules' amendment of that day) and the band's angles (2026-11-16, `planner/src/rules/shots.ts`): `band-left` and
`band-right` (the whole band three-quarter), `pit` (from the barricade, looking up), `reverse` (over the kit, out to the
crowd), `wing-left` and `wing-right` (from the stage's side, across the band). And two whole-rig angles (2026-11-21,
the owner's seventh camera proposal): `corner-left` and `corner-right`, from the side balconies near the back, a person's
height over the deck, across the crowd to the rig at three-quarters, a long lens (38 degrees) so the rig fills the
picture; each frames every emitter the wide shot frames, and walks 4.5 m back along its balcony. A player's close shot, `close-<role>`, is
not the scene's: the rig places it from the player's mark on the show's set (`src/band-cameras.ts`).

A preset may also say how it travels (2026-11-21, the owner of wide shots held 20 to 30 s: "we don't want to jump around
TOO much so that we can still see the cool shows fully, but we also don't want to just sit on a static camera"):
`"track": [[x, y, z], [x, y, z]]`, the two ends of a dolly track (half a track from `pos` to each; an end at `pos` is a
half it does not have), and `"crane": m`, how far it may rise (below zero: come down; at most 8 either way). Its look
stays on `look`, so a run along the track swings the picture round the rig and a crane tilts it. A `camera` cue names
`track` (-1 to 1) and `lift` (0 to 1) as it names `toward`; a cut that names neither lands on the preset's own place,
a creep that names neither keeps where the shot has travelled (`src/rig.ts` cameraPlace). The house's: `wide` 3.5 m
either way across the back and 1.5 m up, `aerial` 8 m either way, `side` 7 m back along the left balcony, `low` 3 m
either way through the crowd; at every end each still frames every emitter it frames from its own place, and stands
clear of the club (`src/hall.test.ts`). Higher was looked at and left: the wide 3 m up (9 m) rises into the beams that
cross over the crowd, near beams smearing across the lens; the aerial 3 m down meets them too, and 3 m up has a truss
in its lens.

### `roles` (optional)

The planner's roles (`planner/README.md`: `truss`, `deck`, `floor`, `towers`, `wash`, `laser`; `wall` is not a
fixture, the `wall` action addresses the LED surface directly) mapped to this scene's clusters. The planner
writes cue sheets against these names and against jobs; the scene file says what plays each role here, so the
scene file stays the contract.

```jsonc
"roles": {
  "truss": ["portal", "house-a", "house-b"],     // a list of entries: cluster names, cluster:<name>, a class, class:<c>, or a group
  "deck": ["mid", "high"],
  "floor": ["deck-floor"],
  "towers": ["towers"],
  "wash": ["portal-wash"],
  "laser": ["laser-top", "laser-house", "laser-foh"]
}
```

The loader validates the block with the rest of the file: a role name outside the planner's six is an error, every
entry must name a cluster, class or group of this scene (never a pair: a role addresses whole clusters, the taste
rules' mirrored pairs), one fixture class serves a role, and a cluster plays at most one role (two roles writing
one cluster's channels would fight). A role not in the block binds by a cluster or class of the same name, as
before (the default scene maps only `laser`, because its laser class spans clusters with disjoint jobs; `truss`,
`deck`, `floor`, `towers` are its cluster names and `wash` its class). A bare name in a cue resolves as a group
first, then a role, then a cluster, then a class, so a role named like a cluster shadows it (`cluster:<name>`
reaches the cluster). The role's clusters should list every job the planner asks of the role
(`planner/README.md`, "Jobs per role"): a cluster that does not holds its aim with a warning (below).

### `cast` (optional)

The show library's roles (`planner/README.md`, "The show library": `frame`, `wash`, `pipes`, `backlight`, `upper`,
`legs`, `shafts`, `house`, `house-shafts`, `spot`, `strobes`, `blinders` and the seven laser roles `stage-lasers`,
`deck-lasers`, `high-lasers`, `house-lasers`, `side-lasers`, `rear-lasers`, `bar-lasers`) mapped to this scene's
clusters, **in order**: the house casts `house` as its three trusses front to back, so the library's `house#2` is
`house-b` here and a front-to-back sequence runs in that order elsewhere too.

```jsonc
"cast": {
  "frame": ["portal"],
  "house": ["house-a", "house-b", "house-c"],     // ordered: front to back
  "stage-lasers": ["laser-top"],
  ...
}
```

The planner binds the library through this block and writes cluster names into the sheet it emits, so the rig never
resolves a cast name itself; the loader holds the block to the contract: every entry names a cluster of the scene
(outright, never a class or a group: the order matters), one fixture class serves a role, and a cluster plays at most
one cast role. It is its own namespace beside `roles`: a cluster may play a planner role and a cast role, since one
sheet is written against one of the two. The planner's binder knows each cluster's jobs and never writes one a
cluster cannot do (a look falls back to its role's `alt` job or leaves that cluster dark; a programme skips it).

### `clusters`

```jsonc
{
  "name": "truss",                      // unique; no ":" (selectors split on it)
  "class": "spot",                      // spot | wash | laser
  "mirror": "pairs+centre",             // pairs | centre | pairs+centre
  "frame": { "up": [0, -1, 0], "fwd": [0, 0, 1] },   // the members' default mount frame
  "members": [                          // outer first; the centre member (x = 0) last for pairs+centre
    { "pos": [-15, 10.55, 0] },
    { "pos": [-10, 10.55, 0] },
    { "pos": [-5, 10.55, 0] },
    { "pos": [0, 10.55, 0] }
  ],
  "home": { "pan": 0, "tilt": 30, "zoom": 10 },      // optional: the pose before the first cue
  "laser": { "beams": 9, "width": 0.06 },            // laser clusters: beams per fan, beam radius (m)
  "jobs": ["at-stage", "over-crowd", "floor"],        // what it can be asked for
  "families": { "over-crowd": { "direction": [0, -0.25, -1] } },   // optional: this cluster's own family for a job it lists
  "note": "portal truss, hanging"
}
```

**The mirror rule.** `pairs`: every member is the left member of a mirrored pair (x < 0) and the right member is
generated at (-x, y, z) with the mirrored frame; the pair is one object, one set of channels, two heads.
`centre`: every member sits on the axis (x = 0), one head each, pan pinned to 0. `pairs+centre`: pairs, with the
last member on the axis. Asymmetric shows come from which clusters are lit, never from where they hang.

**`families`** (optional) gives the cluster its own aim family for a job it lists, in the same point-or-direction
form as the scene's `jobs` block; the scene's family is the default. A job in `families` that the cluster's `jobs`
does not list is an error, and a listed job needs a family from one of the two.

**`own`** (optional, `true`): the rig drives the cluster itself and a sheet never does (the house's `band-spot` row,
the band's follow spots, `src/band-spots.ts`, 2026-11-16). No selector group (`all`, `spots`, ...), class or role
takes it; only its own name (`band-spot`, `cluster:band-spot`) reaches it. Its heads are cone lights in the froxel pass
like any other of their class.

**Members** are listed **outer first**. A pair's **fan weight** is `(n - index) / n` over the n pairs of the
cluster (outer 1, then 2/3, 1/3 for three pairs; 1, 1/2 for two), the centre 0: a cue's `fan` adds `fan x weight`
to each pair's pan, so the fan opens from the outside in. A member may carry its own `frame` (the towers: three
heads on each portal leg with the pan axis along x, and the apex head standing on top) and, in a laser cluster,
its own `laser` spec; otherwise the cluster's apply. A laser cluster needs a spec on the cluster or on every
member; a spec on a spot or wash cluster is an error.

**The mount frame** is `up` (the pan axis) and `fwd` (the beam at pan 0 / tilt 90); `fwd` is made orthogonal to
`up` and both are normalised, so `[1, 0, -0.35]` is fine. The third axis, `right`, is `up x fwd` flipped so that a
positive pan turns **inward** (toward +x for the left member); when that product has no x component (a head on a
portal leg, whose pan sweeps in a plane across the axis) its first non-zero component is made positive instead,
so positive pan turns **up** on a leg. The four common frames:

| mount | up | fwd |
|---|---|---|
| standing on the deck, facing the house | `[0, 1, 0]` | `[0, 0, 1]` |
| hanging from a truss, facing the house | `[0, -1, 0]` | `[0, 0, 1]` |
| hanging from the FOH truss, facing the stage | `[0, -1, 0]` | `[0, 0, -1]` |
| on a portal leg, pan axis across the stage | `[1, 0, 0]` | `[0, 0, 1]` |

Room lasers use the same rule anywhere in the volume: the apron-floor pair has its pan axis horizontal
(`up [0, 0, -1]`, `fwd [0, 1, 0]`: straight up at tilt 90, so tilt tips the fan upstage and pan leans it inward),
the side-wall pair hangs with `fwd [1, 0, -0.3]` (across the room and a little upstage).

**`home`** defaults per class to spot `{0, 30, 10}`, wash `{0, 25, 50}`, laser `{0, 80, 0}` (pan, tilt, zoom).
The laser's `zoom` channel is its fan spread; `width` and `beams` are the fan's defaults, which the `laser` cue
action may change per cue.

## Binding: what a cue sheet may name

A cue's `fixtures` list holds selectors; every one is resolved against the loaded scene when the show is built
(`bindSheet` in [src/cues.ts](../src/cues.ts)), and the sheet is refused with **one error listing every
problem** and the scene's vocabulary when anything is unknown:

```
cue sheet "one" does not bind to scene "club": 11 problems.
unknown fixtures: towers, deck
  bar 54 beat 1 colour: unknown fixture selector "towers": scene "club" has no role map; clusters truss, floor, back,
    wash, laser-floor, laser-wall; classes spot, beam, wash, laser; nothing is called "towers" (the planner's role
    "towers" is not in this scene's role map)
  ...
scene "club" has clusters: truss (spot; at-stage, over-crowd, floor); floor (spot; sky, over-crowd); ...
No role map: the planner's roles bind by cluster and class names. Classes: spot, beam, wash, laser. Groups: ...
```

| selector | means |
|---|---|
| `<role>` | a planner role through the scene's `roles` block (`truss` on the house is the portal and two house trusses) |
| `<cluster>` | a cluster by its scene name (`portal`, `deck-floor`; on the default scene `truss`, `deck`, ... are both the planner's names and the clusters') |
| `<class>` | every cluster of the class: `spot`, `beam`, `wash`, `laser` |
| `role:<role>` | the role, spelled out |
| `cluster:<name>` (or the spike's `lane:<name>`) | a cluster outright; `:even`, `:odd`, `:outer`, `:centre`, `:sides` filter its pairs by index or role |
| `pair:<cluster>:<i>` | one pair (the taste rules forbid it in a show; it is for diagnostics, and the house tour uses it to bring the three-mount laser clusters in one mount per beat) |
| `class:<class>` | the class, spelled out |
| `all`, `spots` | every spot cluster (the spike's `all` never meant the washes or the lasers, and it does not mean the beams, strobes or blinders either) |
| `beams`, `washes`, `lasers`, `strobes`, `blinders` | every beam / wash / laser / strobe / blinder cluster |

A bare name is a **group** first, then a **role**, then a **cluster**, then a **class**: the default scene's cluster
named `lasers` is shadowed by the group of the same name and is reached as `cluster:lasers`, and its `laser` role
shadows the laser class (`class:laser`). The planner's roles (`planner/README.md`: `truss`, `deck`, `floor`,
`towers`, `wash`, `laser`) bind through the `roles` block where a scene has one and by cluster and class names
where it does not. A scene that lacks a role or a cluster the sheet names is a binding error, by design: the scene
file is the contract, and a show for another room is re-addressed (or its role map written), not silently thinned
(`cues/one-heavy-club.json` is `one-heavy.json` re-addressed to the club; the club has no `deck` or `towers`, so
the planner's sheet does not bind to it until a role map says what plays them).

`wall`, `haze` and `camera` are not fixtures: the `wall`, `haze` and `camera` actions address them directly and
their `fixtures` entries are not bound.

## Jobs: a job plus a spread into per-head aims

The first version of the design doc's "a cue asks for a job and a spread; the rig turns that into per-head aims".
An `aim` or `laser` cue may give `job` in place of `pan`/`tilt`:

```json
{ "bar": 128, "beat": 1, "fixtures": ["truss"], "action": "aim", "params": { "job": "at-stage", "fan": 6 }, "duration_beats": 2 }
```

For each pair the rig takes the family for the job (the cluster's own if it has one, else the scene's) and finds
the direction (from the left member's position to the family's point, or the family's direction), expresses it
in the member's mount frame, and reads
off **tilt** (the angle from the pan axis) and **pan** (the turn toward `right`); the right member gets the
mirrored beam from the same two numbers. A centre head keeps **pan 0** and takes the direction projected into
its up/fwd plane as a **signed tilt** (negative reaches the other way through the pan axis: a hanging centre head
pointing upstage sits at tilt -29, not pan 180 / tilt 29). `fan` is the spread, applied exactly as the `fan`
parameter is: `fan x weight` added to each pair's pan (positive crosses inward; use a negative fan to open
outward). The move then goes through the same arrival-with-slew machinery as a pan/tilt cue. `pan` and `tilt`
given beside a `job` are ignored with a warning; for lasers `spread` keeps its meaning of the fan's width.

Binding checks that every cluster a job cue reaches lists that job. A cluster named outright (or through its
class) that does not is an error (`cluster "floor" does not do job "floor" (its jobs: sky, over-crowd)`). A
cluster reached through a **role** that does not **holds its aim**, and the rig reports one warning per cluster
and job (`role "deck" asked for job "cross-room" (first at bar 128 beat 1 aim): cluster "mid" does not do it (its
jobs: at-stage, sky, over-crowd) and holds its aim`; the overlay counts the warnings, the console lists them): the
scene's role map put the cluster there, not the sheet, the design doc names no substitute job, and guessing one
would move a mount somewhere the planner did not ask for. The right fix is the role map (another cluster) or the
cluster's job list (another family). Nothing is clamped to a yoke range: the cluster's job list is the guard
against aims a mount cannot reach, and `pan` lands in (-180, 180], `tilt` in [0, 180] (centre heads (-180, 180]).

The planner emits jobs: its `aim` and `laser` cues carry `job`, `fan` (and `spread`) plus the pose's name, never a
pan or a tilt (`planner/README.md`, "The cue sheet"); the first aim of a class may carry `preset: true`, the pose
the rig gives the pairs before the song. The hand-written sheet `cues/one-heavy.json` names clusters and pan/tilt
directly and produces exactly what it did before the scene file (`npm test` checks every pair at nine song times
against a dump from the literal rig, `src/data/one-heavy.golden.json`).

## house

[house.json](house.json) is the house rig of [docs/RIG-DESIGN.md](../../docs/RIG-DESIGN.md) laid out: one fixed
arena rig, the spike's stage, 96 heads in the twelve clusters of the design's map and 25 laser projectors in its
six, the crowd mass, and scenic covers over the house trusses. Its show is the planner's (`?scene=house&track=one`:
`maps/one.cues.json` through the role map below); its hand-written sheets are
[cues/one-heavy-house.json](../cues/one-heavy-house.json) (bars 127-135 of One on the pilot grid, written against
clusters and jobs only, everything lit from bar 134: the everything-lit bench row) and its tour
[cues/showcase-house.json](../cues/showcase-house.json) (bars 120-145: every cluster and every laser mount in turn,
then the four reference looks) and [cues/showcase-amaranth-house.json](../cues/showcase-amaranth-house.json) (bars
34-49 of Amaranth on its own map, `maps/amaranth.json`: the pre-chorus build, the first chorus and its breakdown,
every action the rig has in three lighting schemes, with per-beat sweeps, a job ballyhoo and a mirrored crossing),
`?scene=house&sheet=one-heavy-house`, `&sheet=showcase-house`, `&sheet=showcase-amaranth-house&track=amaranth`; `SCENE=house npm run
bench` (`SHEET=one-heavy-house` for the signed-off rows). Numbers and captures in [rig/README.md](../README.md),
"The house rig" and "The planner's show".

**The room.** 48 m wide (walls at x = +-24), 40 m deep from the apron (z = 2) to the back wall (z = 42), 18 m
high; the portal, deck, LED wall (z = -12), mid and high upstage trusses exactly as the spike's. Three house
trusses over the crowd, 40 m long, hung from the roof on short drops: `a` at z = 13 (y 14), `b` at z = 26
(y 14.5), `c` at z = 35 (y 15). A FOH structure at z = 38, 26 m wide, 9.5 m high, behind the wide camera at
z = 32. Side-wall mounts at x = +-23.5. The crowd from the pit rail (z = 4) to z = 41 across +-22 m: about 3800
people since 2026-11-11, packed at 3.6 a square metre against the rail and thinning to 1.7 at the back and the sides
(the old mass, `?crowd=lumps`: 1.65 m high with +-0.22 m of lumps at 0.6 m, head-sized). Three scenic covers, 40 x 1.6 m, above the house trusses and
tilted 30 degrees back, dark warm / cool / warm prints at a glow of 0.12. The walls and roof are not drawn and
not occluders: the void is black, there is sky above the portal, and a beam that would hit a side wall glows on
into the dark (an occluder box for the room is a possible later engine item).

**Jobs.** `at-stage` converges on (0, 1.5, -5) as the spike; `over-crowd` on (0, 7, 41), the back wall at 7 m,
so a beam from the deck line clears the pit rail at 2.3 m and a beam from the portal reaches the back of the
house at head height plus five; `sky` [0, 1, 0.25]; `cross-room` level, [1, 0, 0.35] (a ceiling plane across
the room from a house truss, across the stage from a portal leg); `floor` [0.25, -1, 0.35]. Three **focus points**
over the crowd (2026-11-08): `focus:air-front` (0, 9, 10) above the pit, `focus:air-centre` (0, 10, 20) over the
middle of the house, `focus:air-back` (0, 11, 32) over the wide camera; and a fourth for the beams (2026-11-15),
`focus:air-knot` (0, 10.4, 12), level with the portal truss and in front of every beam head, so no shaft gathered on
it comes down to the wide camera's height (`planner/README.md`, "The beams: aims and designs"); the spots, the towers, the deck line and
every laser mount but the floor's list `focus`. `blinder` is listed by the clusters that face the house or the
camera: the deck line, the portal and its washes, the towers, the back house truss, FOH, and the strobe and
blinder clusters.

**Cameras.** `wide` (0, 6, 32) looking at the stage, `mid` (0, 4.8, 24), `low` (0, 2.2, 22): over the heads,
`crowd` (2.5, 2.05, 17) at head height looking up through the lattice (just above the tallest lump), `aerial`
(0, 12.6, 33.5) under the house trusses, just in front of the back truss's scenic cover, looking down the room
(moved 2026-11-09 on the owner's word, "Move it to see the stage": at the roof over the back of the house, (0, 17.2,
40.5), the back cover hid the stage once the laser cores were depth-tested, and from anywhere above the covers the next
one forward hides the portal's top and the wall; under the trusses the sightlines to the portal top, the high truss and
the wall pass beneath trusses b and a), `side` (-21, 5, 12) defined but cued nowhere (the taste rules).

**Roles** (the planner's six on this rig; the reasoning is the role's description in `planner/README.md` against
the cluster's job list, and the owner's eye moves any of these with one line):

| role | clusters | why |
|---|---|---|
| `truss` | `portal`, `house-a`, `house-b` (26 spots) | "the frame: overhead beams": the portal truss and the two house trusses over the crowd, all three doing `at-stage`, `over-crowd` and `floor`; the lattice converging on the stage from over the heads, the money shot toward the back wall from three depths, the frame straight down |
| `deck` | `mid`, `high` (16 spots) | "upstage beams over the heads toward the house": from behind the band, `over-crowd` through the portal opening and `sky` behind it; the two upstage trusses gained `over-crowd` for this (below) |
| `floor` | `deck-floor` (8 spots) | "floor fans rising from the deck": the standing line at deck level, `sky` and `over-crowd`; the cluster's name says what it is, and the kick's fan pump breathes its rising fans |
| `towers` | `towers` (8 spots) | the portal legs: `cross-room` level across the stage, `at-stage` |
| `wash` | `portal-wash` (8 washes) | the fill: `at-stage`, `floor` |
| `laser` | `laser-top`, `laser-house`, `laser-foh` (13 projectors, 174 beams) | "fans over the crowd": the three mounts that do both `over-crowd` and `at-stage`, from three places (the stage top toward the back, the house trusses and FOH toward the stage), so the fans cross over the heads from both ends; the floor, over-the-wall and side-wall mounts (`sky`, `cross-room`) are not driven by the planner yet |

Not played by the first planner (v0, the table above): `house-c`, `foh`, the two beam clusters, `laser-floor`,
`laser-high`, `laser-wall`. *That is history since the planner was rebuilt on the library (2026-11-09): every one of
the house's 25 clusters has a role in the scene's `cast` block, the beam clusters among them (`portal-beam` is the
library's `shafts`, `house-beam` its `house-shafts`). Measured as the rig plays them (`rig/scripts/shafts.ts`,
2026-11-15): the generated shows of the twelve eval tracks light the portal's shafts for 23 to 77% of a song and the
house's for 0 to 33%; the six hand-written target shows, 24 to 87% and 0 to 49%. The side-wall lasers are rested by the
owner's word.*

**The clusters**, as the design's map, with the strawman tuned to the room:

| cluster | class | heads | where (left members, outer first) | jobs |
|---|---|---|---|---|
| `deck-floor` | spot | 8 | standing on the deck line z -10.8, x -13.5 / -9.5 / -5.5 / -1.5 | sky, over-crowd |
| `portal` | spot | 10 | hanging under the portal truss, x -13 / -10 / -7 / -4 / -1 | at-stage, over-crowd, floor |
| `portal-wash` | wash | 8 | portal truss 0.7 m downstage, x -12 / -8.5 / -5 / -1.5 | floor, at-stage |
| `mid` | spot | 8 | mid upstage truss (y 6.05, z -9), x -13.5 / -9.5 / -5.5 / -1.5 | at-stage, sky, over-crowd |
| `high` | spot | 8 | high upstage truss (y 11.75, z -9), same x; its own `over-crowd` | at-stage, sky, over-crowd |
| `towers` | spot | 8 | four up each portal leg at y 9.5 / 7 / 4.5 / 2 (pan axis along x) | cross-room, at-stage |
| `portal-beam` | beam | 8 | portal truss between the spots, 0.5 m upstage, x -11.5 / -8.5 / -5.5 / -2.5 | cross-room, sky; since 2026-11-15 over-crowd (its own family: a parallel rake [0, -0.32, 1] into the crowd in front of the wide camera), floor (its own: straight down, [0, -1, 0.06]), focus |
| `house-a` | spot | 8 | house truss a, facing the stage, x -16 / -11 / -6 / -2 | at-stage, over-crowd, floor |
| `house-b` | spot | 8 | house truss b, same x | at-stage, over-crowd, floor |
| `house-c` | spot | 8 | house truss c, same x; its own `over-crowd` | at-stage, over-crowd |
| `house-beam` | beam | 8 | trusses a and c at x -13.5 and -4, ordered a-outer, c-outer, a-inner, c-inner | cross-room, at-stage; since 2026-11-15 floor (its own: straight down, [0, -1, -0.06]), focus |
| `foh` | spot | 6 | FOH truss (y 9.05, z 38), x -9 / -5.5 / -2 | at-stage |
| `laser-top` | laser, 12 beams | 5 | standing on the portal truss top, x -10 / -5 / 0 (centre) | sky, over-crowd, at-stage, blinder |
| `laser-floor` | laser, 7 beams x 9 cm | 4 | apron floor z 0.3, pan axis horizontal, x -9 / -3.5; its own `cross-room` | sky, cross-room, over-crowd, blinder |
| `laser-high` | laser, 12 beams | 2 | standing on the high truss top over the wall, x -7 | sky, over-crowd, blinder |

The stage's three laser mounts list `blinder` (into the active camera's lens) and the deck-edge Vs `over-crowd` (skimming
the heads) since the Becoming Insane target show (2026-11-08), where the owner asked for lasers from the stage pointing
out at and over the audience.
| `laser-house` | laser, 15 beams | 6 | hanging under trusses a, b, c at x -7, facing the stage; its own `over-crowd` | at-stage, over-crowd, floor |
| `laser-wall` | laser, 9 beams | 6 | side walls x -23.5: (y 7, z 10), (y 7, z 24), (y 3.5, z 34), aimed across and a little upstage | cross-room, over-crowd |
| `laser-foh` | laser, 12 beams | 2 | FOH truss x -12, facing the stage; its own `over-crowd` | at-stage, over-crowd, floor |
| `laser-bar` | laser, 6 beams | 8 | standing along the deck front at floor level (y 0.3, z 1.5) at x -11.2 / -8 / -4.8 / -1.6, between and in front of the floor Vs (added 2026-11-08 for the Sandstorm show: more laser heads that move); its own `over-crowd` skims the front rows at 20 degrees (the lowest beams of a fan meet the front row's face 2.5 m out, the rest run low over the heads) and its `cross-room` climbs at 21 (2026-11-09; 42 and 24 before, to clear the crowd's undrawn box) | sky, over-crowd, cross-room, focus, blinder |
| `laser-mid` | laser, 10 beams | 5 | standing on the mid upstage truss top (y 6.9, z -9, in front of the LED wall), x -11 / -5.5 / 0 (centre): the centre truss's row, fans straight ahead out through the portal (added 2026-11-10: the owner, "the lasers only come from above or below, never straight ahead"); home lifts 8 degrees so a fan lit at home clears the cameras; its own `over-crowd` rises to 10 m at the back wall (over the wide camera) and its own `floor` comes down onto the middle of the house | over-crowd, sky, at-stage, floor, focus, blinder |
| `laser-pillar` | laser, 9 beams | 2 | standing on a bracket on the downstage face of each portal leg (x -14, y 5.75, z 0.5), facing across the stage (pan axis vertical, positive pan turns toward the house): the side pillars' lasers (added 2026-11-10, same note: "or from the sides of the stage"; the side walls' lasers stay off). Flat its fans read as two lines from the house, so they mostly stand upright (`roll` 90: the library's `gate`); its own `cross-room` runs a little down and toward the house, its own `floor` onto the front half of the crowd | cross-room, at-stage, over-crowd, sky, floor, focus |
| `strobe-portal` | strobe | 8 | a bar along the portal truss front (y 11, z 0.45) between the spots, x -11.5 / -8.5 / -5.5 / -2.5, facing the house | over-crowd, blinder |
| `strobe-house` | strobe | 6 | a pair of cells on each house truss at x -8.5 (a, b, c), facing the back of the house | over-crowd, floor, blinder |
| `blinder-portal` | blinder | 2 | the portal truss front at x -7, facing the house | blinder, over-crowd, at-stage |
| `blinder-house` | blinder | 6 | one 4-cell unit at each end of the three house trusses (x -18.5), facing the house | blinder, over-crowd, floor |

96 heads (72 spots, 16 beams, 8 washes), 14 strobe cells and 8 blinder units (118 cone lights in the froxel
pass), 25 projectors, 280 laser beams at the fan defaults (600 at the 24-beam maximum); with the laser bar (2026-11-08), the
centre truss's row and the pillars (2026-11-10), 40 projectors and 396 beams. The LED wall piece asks
for `pitch` 16: 448 x 144 LEDs, so the wall's title card is legible from the wide camera. Every job has lasers from at least two places: `at-stage` from the
stage top, the house trusses and FOH; `over-crowd` from the stage top, over the wall, the house trusses, the
side walls and FOH; `sky` from the stage top, the floor and over the wall; `cross-room` from the floor and the
side walls; `floor` from the house trusses and FOH.

**Changes from the design doc's strawman, and why:**

- *House depth and the back truss.* The doc's "three house trusses at a third, two thirds and the back of the
  house" are at z = 13, 26 and 35: the back one is 7 m short of the back wall so it hangs over the crowd, not
  over the wall, and so FOH (z 38) sits behind the wide camera as the doc asks without the two structures
  coinciding.
- *`house-c` over-crowd.* The scene's over-crowd point (0, 7, 41) lies beneath the back truss, so the cluster
  carries its own family: a direction toward the stage, descending one in four, which passes the pit rail at
  6.8 m. That needed the per-cluster `families` field (new in this scene).
- *`laser-house` over-crowd and `floor`.* From rigging over the audience, "over the heads" means toward the
  stage (photo 5): the cluster's own family converges above the apron (0, 6, -4), so the three depths make
  flat beams over the crowd toward the stage. `floor` (down onto the crowd) is added to `laser-house` and
  `laser-foh`, which the doc's laser table did not list, so that `floor` too has lasers from two places.
- *`laser-foh` over-crowd* likewise runs toward the stage (direction [0, -0.12, -1]: 5 m at the pit rail), since
  the house point is 3 m behind the mount.
- *`laser-floor` cross-room* is its own family rising 0.15 per metre ([1, 0.15, 0.25]: 2.6 m at the pit rail)
  because the scene's level cross-room would run from a floor mount into the deck.
- *`towers`.* The doc's eight are four up each leg at 2, 4.5, 7 and 9.5 m; the spike's apex head on top of the
  portal is gone (the doc counts eight, all on the legs).
- *`house-beam`* is one cluster of four pairs across trusses a and c, ordered a-outer, c-outer, a-inner,
  c-inner so a fan opens from the outside on both trusses (weights 1, 3/4, 1/2, 1/4).
- *Over-crowd at 7 m, not the spike's (0, 4, 36).* At 4 m a beam from the deck line (y 0.35) would hit the
  crowd at the pit rail; at 7 m on the back wall it clears the heads by half a metre there and rises.
- *Cross-room level* ([1, 0, 0.35], the spike's had no z lean to speak of) so the house beams make a flat
  ceiling across the room at truss height.
- *Laser specs.* 12 beams on the stage top and over the wall, 15 on the house trusses (the dense cyan fans of
  photo 5), 9 on the walls, 7 thick (9 cm) on the floor, 12 at FOH: 280 beams, within the per-tile list the
  cull pass keeps (raised from 31 to 63 beams per tile for this rig).
- *Cameras.* `low` is 2.2 m up (over the heads: the crowd is 1.65 m with lumps to 1.87) and `crowd` 2.05 m;
  `aerial` and `side` added as the doc lists them.
- *`mid` and `high` do `over-crowd`* (the doc's table gave them at-stage and sky; the spike's default scene has
  over-crowd on both) so the planner's `deck` role can ask them for beams over the heads toward the house:
  from the mid truss (y 6.05) the scene's point (0, 7, 41) passes through the portal opening at 6.2 m and over
  the pit rail at 6.3 m; the high truss (y 11.75) has its own family, the point (0, 10.5, 41), because the
  scene's point would put its beams through the portal header (top 11.25 m): at 10.5 m on the back wall they
  clear it by 0.3 m at z = 0 and run high over the house.
- *Scenic covers* are three tilted panels above the house trusses (above, not below: the trusses' heads hang
  under them and a beam does not occlude on geometry), one per truss, not a chevron; dark prints at a faint
  glow so they never dominate.
- *The crowd* is a single lumpy surface with skirts, head-sized lumps (0.6 m cells, +-0.22 m): a mass, never
  figures, as the doc says.
- *Strobes and blinders* (2026-11-08, docs/SHOW-LANGUAGE.md section 6): the strobe bar sits on the portal truss's
  front face between the spots (the beams hang 0.5 m upstage of the spots, the strobes 0.45 m downstage, so
  nothing coincides); the house strobe cells at x +-8.5 fall between the spots at 6 and 11 on each truss; the
  blinder pair on the portal at x +-7 sits on the truss face above the spot at -7; the house blinders hang at the
  trusses' ends (x +-18.5), outside the outer spots at 16, facing the house (+z), so they flood the house and the
  camera positions, not the stage.

## Adding a scene

1. Copy `club.json`, rename it, set `name` and `sheet`.
2. Place the pieces and the clusters in the units above; keep left members at x < 0 and centre members at x = 0.
3. `npm test` (the loader tests load every scene in this folder's tests; add a case for the new one) and
   `npm run dev`, then `?scene=<name>`; a validation error shows on the page with the cluster and field.
4. One bench pass: `SCENE=<name> MODES=froxel GRIDS=480x270x160 FEATURES=all npm run bench` writes
   `spike/bench-<name>.json` and `<name>-` captures without touching the default's.
