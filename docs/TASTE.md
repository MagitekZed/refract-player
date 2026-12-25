# The taste rules

These are the owner's standing constraints on what the show may look like. They
were arrived at over three months of eye-evals on Prism, several by building the
opposite and rejecting it. They are the specification; everything else in this
repo is a means.

## Synchronicity

- **Perfect synchronicity of connected elements.** Elements that belong
  together move together, exactly.
- **No per-element jitter, ever.** A "humanize" pass was built and rejected.
  Asymmetry is allowed only as a *sequence* — asymmetry with intent, that
  resolves back into the whole (a fill walking across a row and landing on the
  full row). Jitter is asymmetry without intent, and stays banned.
- **Mirrored pairs are exact.** The rig is composed on the centre axis; the
  mirror axis is vertical. *Amended 2026-11-08 (the owner, on the Sk8er Boi
  target show): asymmetry is allowed as a sequence.* A brightness sequence may
  run across the stage from the audience's left to its right, or answer one
  side with the other, and resolve into the whole (the rig's `left-right`,
  `right-left` and `sides` chase orders). Aim stays mirrored: the two members
  of a pair still point as one, and a head on one side never moves alone.
  *Amended 2026-11-09 (the owner, on the show library's sweeps: "i like the
  left to right travel"): the aim may be lopsided while a travel is in
  flight.* A front may cross the stage through the aims themselves, one head
  after another from one side to the other (the rig's `left-right` and
  `right-left` stagger orders): each pair's far member makes the same move as
  its partner, later. When the front has passed, every pair is mirrored again;
  no pose is ever HELD unmirrored, and a pair is not moved again until the
  front has passed it.

## Motion

- **No twitch.** Rapid-fire is welcome on intense passages, but it must be
  crisp: no bouncing, no overshoot, no rapid direction reversals. Twitch is an
  artifact class, not an intensity level.
- **Mechanical honesty.** Every element obeys motion limits for its class;
  large elements move slower; nothing teleports. *Fast things happen in light,
  slow things happen in metal.* Instant looks are achieved with pre-positioned
  elements and intensity sequencing — switching an emitter on or off is
  instant, moving it is not. The camera is mechanical too.
- **Beat-sacred arrivals.** A move lands exactly on its beat. Inertia extends
  durations; it never delays an arrival.
- **Slow, stately looks never on drops.**
- **The beat pumps brightness and fan width. It never jitters aim.**

## Light

- **Near-black canvas.** The void where nothing is present is black. Solid
  objects may be visible; the stage is a place, not a backdrop. No full-screen
  flash veils.
- **Light is confident where it is earned.** Restraint outside the big
  moments; no intensity amplification over a flat quiet passage.
- **The LED wall never dominates,** except where the sheet gives it the scene.
  *Amended 2026-11-08 (the owner, on the Sk8er Boi target show): in a passage
  whose content is the display (a waveform under a quiet pre-chorus, a title
  card) the wall may be the brightest thing in the frame; the rule stands
  everywhere else.* *Amended again 2026-11-08 (the owner, on the Someone Like
  You target show): "the LED wall should generally be brighter, without
  having too much emitted light (unlike the spotlight cones and such)". The
  display reads bright (a title card at full, a melody line on the roll at
  0.85); what it throws into the haze and onto the deck stays low (the
  sheet's `light` cut as the `intensity` rises). Dominating is about the light
  it casts and the area it fills, not the brightness of a thin line.*

## Composition

- **Focus comes from composition, motion and colour — never from dimming.**
  Dimming the supporting elements to make a lead read was tried and the owner
  consistently preferred it off. Fullness over hierarchy.
- **Head-on static rig; camera editorial only.** Creep and cut; no lateral
  angles, no fake crowd, no moving trusses. The grammar is composed for one
  viewpoint.
  *Amended 2026-11-16 (the owner, on the band's camera shots: "lets go ahead
  and add all of those new shots, but lets mostly focus on the lightshow as
  that was the original purpose, and the band is there to enhance the look of
  the "visualizer". i think the side and aerial shots with all the changes will
  read better now as well"): the side and aerial shots take turns with the
  middle one, and the band's shots (the whole band from the house's side, the
  pit, the stage's wing, over the kit to the crowd, a player close) cut in for
  a few bars at the band's moments; the head-on wide shot keeps 40 % of the
  time at the least ("lets say that wide gets at least 40%"), the closest shots
  15 % at the most. Still creep and cut: no camera flies.*
  *Amended 2026-11-17 (the owner, of Yellow's two minutes on the wide shot:
  "that's TOO still, even for a slow song"): no shot is held past its class's
  cap (45 s still and slow, 36 mid, 30 fast and frantic); a longer hold is
  broken by a phrase from another angle that frames the light about as well.
  A creep does not count as a change of shot.*
- **Development is scheduled against the song's intensity.** Long sections
  must introduce elements; repetition should repeat the *frame* and vary the
  *content* — identity recognisable, detail developing.
- **Variety is a boon.** More vocabulary, more styles, more patterns; a fixed
  go-to move (a fan width cycling, a beam waving back and forth) reads as lame.
- **Dosage is measured against real songs, never synthetic fixtures.** A rare
  gesture earns its rarity by measurement on the actual library.

## The show as a whole

- **The show must match the song's speed and weight.** A fast song gets a fast
  show; a slow, melancholy song gets stillness. Section contrast still exists
  within that (the chorus of a quiet song still blooms, relative to its own
  baseline). This was the unmet rule that ended Prism.
- **Choreographed, not reactive.** The show should feel directed to this song,
  the way a lighting designer would program it, not like a signal meter.
- **Deterministic per song.** Two plays of one track are the same show.
  Variation is structural and seeded, never random wobble.

## Process

- **Evaluate-first.** The owner's eyes and ears are ground truth; screenshots
  and the eval instrument outrank theory.
- **Plumb, then validate, then consume.** A new measurement is shown to the
  owner before anything in the show depends on it.
- **Gates must have teeth.** A test that guards a rule is proven by
  reintroducing the bug and watching it go red on its own assertion.
- **Never auto-relaunch the app.** Build and report; the owner runs it.
