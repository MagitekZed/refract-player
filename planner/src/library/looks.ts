// Looks: a section's frame (docs/SHOW-LANGUAGE.md section 4, "Section"): a position per role, a level, a palette slot,
// the laser formation kinds each laser role may wear, the motion families the look allows, a camera and a wall pool.
// The geometry is borrowed from the six sheets (each look names the sheet and look it came from); the colours, the
// formations' variants and the wall's programme are not, they come from the song's palette and seed (emit.ts). A look's
// levels are as written at its native class (its first source's); the emitter scales them to the song's class. A role
// with `from: g` is held back until the look's growth reaches g: what the first chorus keeps for the later ones.
import type { LibLook, RoleLook, JobName, Slot, FormationKind } from "./types.ts";

const r = (level: number, job?: JobName, fan?: number, slot?: Slot, extra: Partial<RoleLook> = {}): RoleLook => ({ level, ...(job ? { job } : {}), ...(fan !== undefined ? { fan } : {}), ...(slot ? { slot } : {}), ...extra });
const lz = (level: number, job: JobName, formation: FormationKind[], slots: Slot[], extra: Partial<RoleLook> = {}): RoleLook => ({ level, job, formation, slots, ...extra });

export const LOOKS: LibLook[] = [
  {
    id: "dark-title", kind: "frame",
    tags: { classes: ["still", "slow", "mid", "fast", "frantic"], fns: ["intro"], from: [{ sheet: "someone-like-you", looks: ["intro"] }, { sheet: "losing-my-religion", looks: ["intro"] }, { sheet: "becoming-insane", looks: ["riff"] }, { sheet: "sandstorm", looks: ["intro"] }, { sheet: "sk8er-boi", looks: ["intro"] }], note: "a dark stage under the title card, the heads already where the first light will find them; the lead's keys low and dim, nothing else lit until the treatment brings it in" },
    roles: { frame: r(0, "at-stage", 4, "primary", { zoom: 8 }), wash: r(0, "at-stage", 4, "warm"), pipes: r(0, "sky", 6, "primary", { zoom: 10 }), backlight: r(0, "sky", 6, "primary"), upper: r(0, "sky", 8, "primary"), legs: r(0, "cross-room", 0, "primary"), shafts: r(0, "sky", 0, "white"), house: r(0, "at-stage", 8, "warm", { zoom: 10 }), spot: r(0, "at-stage", 0, "warm", { zoom: 5 }), "deck-lasers": lz(0.22, "sky", ["keys-low"], ["secondary"], { keys: "lead" }), "stage-lasers": lz(0, "over-crowd", ["keyboard"], ["secondary"], { keys: "lead" }) },
    camera: { preset: "wide", creep: true }, wall: ["title"], wallLevel: 1, transition: 2, fade: 0, haze: 0.03, motion: ["level", "keys", "pulse"],
  },
  {
    id: "columns", kind: "frame",
    tags: { classes: ["still", "slow", "mid"], fns: ["verse", "intro", "outro", "instrumental"], from: [{ sheet: "someone-like-you", looks: ["verse", "turn"] }, { sheet: "losing-my-religion", looks: ["verse"] }, { sheet: "children", looks: ["riff", "outro"] }, { sheet: "becoming-insane", looks: ["riff", "outro"] }], note: "tight columns from the frame onto the band, the wash on the singer, the pipes standing dim behind, the lead's keys low under the voice; the house dark" },
    roles: { frame: r(0.35, "at-stage", 4, "primary", { zoom: 8 }), wash: r(0.3, "at-stage", 4, "warm"), pipes: r(0.2, "sky", 6, "primary", { zoom: 10 }), house: r(0, "at-stage", 8, "warm", { zoom: 10 }), legs: r(0.12, "cross-room", 0, "secondary", { from: 0.5 }), spot: r(0, "at-stage", 0, "warm", { zoom: 5 }), "deck-lasers": lz(0.14, "sky", ["keys-low"], ["secondary"], { keys: "lead" }) },
    variants: [{ pipes: { job: "over-crowd", fan: 12 } }, { frame: { fan: 8, zoom: 12 }, pipes: { fan: 12 } }],
    camera: { preset: "mid", creep: true }, wall: ["frame", "stars", "roll-lead", "constellation", "harp", "ribbon", "rose"], wallLevel: 0.5, transition: 4, fade: 8, haze: 0.03, motion: ["sway", "sweep", "pulse", "keys", "beam-step", "level"],
  },
  {
    id: "silhouette", kind: "frame",
    tags: { classes: ["mid", "fast", "frantic"], fns: ["verse", "bridge"], needs: ["kick"], from: [{ sheet: "sk8er-boi", looks: ["verse"] }], note: "a backlit silhouette: dark in front of the band, the upstage truss and the deck line thrown white over the heads on the kick, the legs flashing the snare across the room, the frame's ghost as thin shafts; no laser on steadily" },
    roles: { frame: r(0, "over-crowd", 10, "white", { zoom: 10 }), wash: r(0.3, "at-stage", 4, "warm"), backlight: r(0.6, "over-crowd", 14, "white"), upper: r(0, "over-crowd", 20, "white"), pipes: r(0.45, "over-crowd", 14, "white"), legs: r(0.15, "cross-room", 0, "white"), shafts: r(0.35, "sky", 0, "white"), house: r(0, "at-stage", 10, "white"), "house#3": r(0, "over-crowd", 8, "white"), spot: r(0, "at-stage", 6, "white") },
    camera: { preset: "mid", creep: true }, wall: ["bars", "kick", "stars", "heartbeat", "shapes"], wallLevel: 0.15, transition: 2, fade: 2, haze: 0.035, motion: ["pulse", "accent", "chase", "scissors", "sweep", "colour", "strobe"],
  },
  {
    id: "backlight-groove", kind: "frame",
    tags: { classes: ["mid", "fast", "frantic"], fns: ["verse", "instrumental", "intro"], needs: ["kick"], from: [{ sheet: "becoming-insane", looks: ["groove"] }, { sheet: "children", looks: ["beat", "groove"] }], note: "a backlight tunnel from upstage pumping on the kick, the legs running on the hats, the first house truss at the stage, a beam walking along the stage lasers" },
    roles: { frame: r(0.35, "at-stage", 6, "primary", { zoom: 8 }), wash: r(0.3, "at-stage", 4, "primary"), backlight: r(0.6, "over-crowd", 14, "primary"), upper: r(0.5, "sky", 18, "primary"), legs: r(0.5, "cross-room", 0, "secondary"), shafts: r(0.3, "sky", 0, "white"), "house#1": r(0.4, "at-stage", 10, "secondary"), "house#2": r(0, "at-stage", 8, "secondary", { from: 1 }), pipes: r(0.6, "sky", 16, "secondary"), "stage-lasers": lz(0.4, "over-crowd", ["fan", "keyboard", "fan-odd", "wide-sheet"], ["secondary"]), "house-lasers": lz(0.4, "at-stage", ["fan", "lattice", "canopy"], ["primary"], { from: 1 }), "deck-lasers": lz(0, "sky", ["fan"], ["secondary", "primary"]) },
    variants: [{ backlight: { job: "sky", fan: 10 }, upper: { job: "over-crowd", fan: 16 } }, { "house#1": { job: "over-crowd", fan: 12 }, frame: { job: "over-crowd", fan: 10, zoom: 12 } }],
    camera: { preset: "mid", creep: true }, wall: ["kick", "ripples", "ridge", "drums", "shapes", "heartbeat", "circuit", "tide", "letters"], wallLevel: 0.5, transition: 2, fade: 0, haze: 0.035, motion: ["pulse", "accent", "chase", "wave", "can-can", "circle", "beam-walk", "beam-step", "keys"],
  },
  {
    id: "ceiling", kind: "frame",
    tags: { classes: ["slow", "mid", "fast"], fns: ["verse", "instrumental", "chorus"], needs: ["kick"], from: [{ sheet: "children", looks: ["groove"] }], note: "a ceiling of beams over the heads from the house trusses toward the stage, filling in and then walking on the hats; columns on the band, the pipes leaning out over the heads on the bass, sheets low from the deck" },
    roles: { frame: r(0.4, "at-stage", 4, "primary", { zoom: 8 }), pipes: r(0.3, "over-crowd", 12, "secondary", { zoom: 10 }), "house#1": r(0.25, "at-stage", 8, "primary", { zoom: 10 }), "house#2": r(0.2, "at-stage", 8, "primary", { zoom: 10 }), shafts: r(0.06, "sky", 0, "white"), legs: r(0.1, "cross-room", 0, "secondary"), wash: r(0.15, "at-stage", 4, "secondary"), "house-lasers": lz(0.3, "over-crowd", ["lattice", "canopy"], ["accent"]), "deck-lasers": lz(0.32, "sky", ["sheets"], ["secondary"]) },
    variants: [{ pipes: { job: "sky", fan: 10 }, frame: { job: "over-crowd", fan: 10, zoom: 12 } }],
    camera: { preset: "mid", creep: true }, wall: ["ridge", "ripples", "stars", "contour", "tide", "constellation"], wallLevel: 0.7, transition: 4, fade: 2, haze: 0.036, motion: ["pulse", "accent", "chase", "beam-walk", "fill", "turn", "sway"],
  },
  {
    id: "pre-subtract", kind: "frame",
    tags: { classes: ["still", "slow", "mid", "fast"], fns: ["build", "verse"], needs: ["voice"], from: [{ sheet: "sk8er-boi", looks: ["pre"] }, { sheet: "someone-like-you", looks: ["pre"] }], note: "the pre-chorus: subtracted to the frame on the stage and two trusses to the sky in a deep colour; the wall may lead with the mix" },
    roles: { frame: r(0.5, "at-stage", 6, "night", { zoom: 10 }), wash: r(0.35, "at-stage", 4, "accent"), backlight: r(0.45, "sky", 0, "accent"), upper: r(0.45, "sky", 0, "accent"), pipes: r(0.35, "sky", 8, "night"), "house#1": r(0, "at-stage", 6, "night"), legs: r(0, "at-stage", 0, "night", { alt: "cross-room" }), shafts: r(0, "sky", 0, "accent"), "high-lasers": lz(0, "sky", ["fan"], ["accent"]), "stage-lasers": lz(0, "over-crowd", ["fan"], ["accent"]) },
    camera: { preset: "wide", creep: true }, wall: ["waveform", "ribbon"], wallLevel: 0.32, transition: 4, fade: 4, haze: 0.03, motion: ["level", "sweep", "fill", "pulse", "sway"],
  },
  {
    id: "breath", kind: "hold",
    tags: { classes: ["still", "slow", "mid"], fns: ["break", "build"], from: [{ sheet: "someone-like-you", looks: ["breath"] }], note: "the bar before a chorus: everything but the singer's light dims to a floor and holds while the heads travel to the chorus's places" },
    roles: { frame: r(0.12), wash: r(0.3), pipes: r(0.08), house: r(0.06), legs: r(0), shafts: r(0), backlight: r(0), upper: r(0) },
    wall: null, transition: 4, fade: 4, motion: ["level"],
  },
  {
    id: "bloom", kind: "frame",
    tags: { classes: ["still", "slow"], fns: ["chorus"], from: [{ sheet: "someone-like-you", looks: ["chorus"] }, { sheet: "losing-my-religion", looks: ["chorus"] }], note: "the chorus as a bloom: the frame swung over the crowd, the first house truss answering at the stage, the pipes to the sky, the lead's keys rising over the crowd; later returns bring the other trusses, the legs, the spotlight from behind and the upstage trusses" },
    roles: { frame: r(0.55, "over-crowd", 10, "warm", { zoom: 14 }), wash: r(0.4, "at-stage", 4, "warm"), pipes: r(0.45, "sky", 12, "secondary", { zoom: 10 }), "house#1": r(0.4, "at-stage", 8, "warm", { zoom: 10 }), "house#2": r(0.35, "at-stage", 8, "warm", { zoom: 10, from: 1 }), "house#3": r(0.35, "at-stage", 8, "warm", { zoom: 10, from: 2 }), spot: r(0.3, "at-stage", 6, "warm", { zoom: 10, from: 2 }), shafts: r(0.3, "sky", 0, "warm"), legs: r(0.15, "cross-room", 0, "primary", { from: 1 }), backlight: r(0.25, "over-crowd", 10, "secondary", { from: 2 }), upper: r(0.25, "over-crowd", 12, "secondary", { from: 2 }), "stage-lasers": lz(0.2, "over-crowd", ["keyboard"], ["secondary"], { keys: "lead" }), "deck-lasers": lz(0, "sky", ["keys-low"], ["secondary"], { keys: "lead" }) },
    variants: [{ pipes: { job: "over-crowd", fan: 12 } }, { frame: { job: "at-stage", fan: 12, zoom: 14 }, "house#1": { job: "over-crowd", fan: 8 } }],
    camera: { preset: "low", creep: true }, wall: ["roll", "ridge", "aurora", "ribbon", "constellation", "rose", "cover-kaleido"], wallLevel: 0.8, transition: 4, fade: 8, haze: 0.04, motion: ["sway", "wave", "sweep", "pulse", "accent", "keys", "level"],
  },
  {
    id: "chorus-full", kind: "frame",
    tags: { classes: ["mid", "fast", "frantic"], fns: ["chorus", "drop"], from: [{ sheet: "sk8er-boi", looks: ["chorus"] }, { sheet: "becoming-insane", looks: ["lead"] }, { sheet: "children", looks: ["lift"] }], note: "the chorus at full: the frame over the crowd pumping deep, the house answering white at the stage, the deck line to the sky, the upstage trusses over the heads and to the sky; the lasers enter mount by mount and the later returns bring the back truss, the house shafts, the spotlight and the canopy" },
    roles: { frame: r(0.8, "over-crowd", 10, "primary", { zoom: 10 }), wash: r(0.5, "floor", 6, "primary"), "house#1": r(0.8, "at-stage", 10, "white"), "house#2": r(0.7, "at-stage", 8, "white"), "house#3": r(0.6, "over-crowd", 8, "primary", { from: 1 }), backlight: r(0.8, "over-crowd", 12, "white"), upper: r(0.7, "sky", 24, "secondary"), pipes: r(0.75, "sky", 16, "primary"), legs: r(0.6, "cross-room", 0, "white"), shafts: r(0.7, "sky", 0, "white"), "house-shafts": r(0.5, "cross-room", 0, "white", { from: 1 }), spot: r(0.5, "at-stage", 6, "primary", { from: 2 }), "stage-lasers": lz(0.55, "over-crowd", ["fan", "cone", "wide-sheet", "fan-odd", "spokes"], ["primary", "white"]), "house-lasers": lz(0.45, "at-stage", ["fan", "fan-odd", "lattice", "comb"], ["white"]), "deck-lasers": lz(0.45, "sky", ["fan", "sheets", "pillars", "comb"], ["primary", "white"], { from: 1 }), "high-lasers": lz(0.5, "sky", ["fan-odd", "fan", "cone"], ["secondary"], { from: 1 }) },
    variants: [{ frame: { job: "floor", fan: 14 }, "house#1": { job: "over-crowd", fan: 12 }, "house#2": { job: "over-crowd", fan: 10 } }, { backlight: { job: "sky", fan: 18 }, upper: { job: "over-crowd", fan: 20 }, pipes: { job: "over-crowd", fan: 14 } }],
    camera: { preset: "low", creep: true }, wall: ["eq", "kaleido", "ridge", "twist", "cover-tiles", "echo"], wallLevel: 0.3, transition: 2, fade: 0, haze: 0.04, motion: ["pulse", "accent", "wave", "can-can", "circle", "scissors", "ballyhoo", "sweep", "converge", "colour", "chase", "beam-walk", "spin", "ripple", "fill", "strobe"],
  },
  {
    id: "lift", kind: "frame",
    tags: { classes: ["mid", "fast"], fns: ["chorus", "drop", "instrumental"], needs: ["kick"], from: [{ sheet: "children", looks: ["lift"] }], note: "white and sky: the frame over the crowd, the house at the stage, the pipes and the back truss to the sky, a beam stepping along the stage lasers on every kick, sheets from the deck" },
    roles: { frame: r(0.45, "over-crowd", 12, "white", { zoom: 14 }), pipes: r(0.35, "sky", 10, "secondary", { zoom: 8 }), backlight: r(0.2, "sky", 6, "secondary"), "house#1": r(0.3, "at-stage", 10, "secondary"), "house#2": r(0.25, "at-stage", 10, "secondary"), "house#3": r(0.3, "at-stage", 10, "white", { from: 1 }), upper: r(0.25, "over-crowd", 14, "white", { from: 1 }), legs: r(0.08, "cross-room", 0, "white"), shafts: r(0.08, "sky", 0, "white"), wash: r(0.18, "at-stage", 4, "secondary"), "stage-lasers": lz(0.45, "over-crowd", ["keyboard"], ["white"]), "deck-lasers": lz(0.35, "sky", ["sheets"], ["secondary"]), "house-lasers": lz(0.3, "over-crowd", ["lattice"], ["accent"], { from: 1 }) },
    variants: [{ pipes: { job: "over-crowd", fan: 12 }, backlight: { job: "over-crowd", fan: 12 } }, { frame: { job: "at-stage", fan: 6, zoom: 10 }, "house#1": { job: "over-crowd", fan: 12 }, "house#2": { job: "over-crowd", fan: 10 } }],
    camera: { preset: "low", creep: true }, wall: ["eq", "ridge", "ripples", "shapes", "contour", "cover-kaleido"], wallLevel: 0.45, transition: 2, fade: 0, haze: 0.038, motion: ["pulse", "accent", "wave", "circle", "zip", "beam-step", "spin", "turn", "converge", "fill", "chase"],
  },
  {
    id: "drop", kind: "frame",
    tags: { classes: ["mid", "fast", "frantic"], fns: ["drop", "chorus"], from: [{ sheet: "becoming-insane", looks: ["drop"] }, { sheet: "sandstorm", looks: ["drop"] }, { sheet: "sk8er-boi", looks: ["chorus"] }], note: "lit to the ceiling: the frame pounding the deck, the house lattice at the stage, the upstage trusses over the heads and to the sky, every laser mount" },
    roles: { frame: r(0.85, "floor", 14, "primary", { zoom: 8 }), wash: r(0.5, "floor", 6, "primary"), "house#1": r(0.8, "at-stage", 12, "white"), "house#2": r(0.7, "at-stage", 10, "secondary"), "house#3": r(0.6, "over-crowd", 10, "primary"), backlight: r(0.8, "sky", 14, "secondary"), upper: r(0.75, "over-crowd", 22, "white"), pipes: r(0.75, "sky", 18, "white"), legs: r(0.7, "cross-room", 0, "secondary"), shafts: r(0.75, "sky", 0, "white"), "house-shafts": r(0.55, "cross-room", 0, "white"), spot: r(0.5, "at-stage", 4, "primary"), "stage-lasers": lz(0.55, "over-crowd", ["fan", "cone", "wide-sheet", "spokes"], ["secondary", "white"]), "house-lasers": lz(0.5, "at-stage", ["fan", "lattice", "fan-odd", "comb"], ["secondary", "white"]), "high-lasers": lz(0.5, "sky", ["fan-odd", "fan"], ["secondary"]), "deck-lasers": lz(0.5, "sky", ["sheets", "fan", "pillars"], ["white", "primary"]), "bar-lasers": lz(0.5, "over-crowd", ["bar-fan", "comb"], ["white", "primary"]) },
    variants: [{ frame: { job: "over-crowd", fan: 12 }, backlight: { job: "over-crowd", fan: 14 } }, { "house#1": { job: "over-crowd", fan: 12 }, "house#2": { job: "floor", fan: 10, alt: "at-stage" }, upper: { job: "sky", fan: 24 } }],
    camera: { preset: "low", creep: true }, wall: ["eq", "kaleido", "weave", "mosaic", "circuit", "twist", "booms", "cover-tiles", "echo"], wallLevel: 0.5, transition: 2, fade: 0, haze: 0.042, motion: ["pulse", "accent", "wave", "can-can", "circle", "scissors", "ballyhoo", "zip", "converge", "colour", "chase", "beam-walk", "beam-step", "spin", "ripple", "stare", "turn", "fill", "strobe"],
  },
  {
    id: "strip", kind: "frame",
    tags: { classes: ["mid", "fast", "frantic"], fns: ["verse", "instrumental", "breakdown", "build"], needs: ["kick", "bass"], from: [{ sheet: "becoming-insane", looks: ["strip"] }], note: "the kick and the bass alone: the frame's columns stomping the deck, the legs answering side to side, sheets of light from the deck; the wall the bass's waveform" },
    roles: { frame: r(0.75, "floor", 6, "primary", { zoom: 6 }), wash: r(0.12, "floor", 4, "primary"), legs: r(0.45, "cross-room", 0, "white"), "house-shafts": r(0, "cross-room", 0, "white"), "deck-lasers": lz(0.5, "sky", ["sheets"], ["primary"]), "stage-lasers": lz(0, "over-crowd", ["fan"], ["primary"]) },
    camera: { preset: "mid", creep: true }, wall: ["waveform", "tide", "booms", "heartbeat"], wallLevel: 0.3, transition: 2, fade: 0, haze: 0.035, motion: ["pulse", "chase", "beam-walk", "fill", "level"],
  },
  {
    id: "pools", kind: "frame",
    tags: { classes: ["slow", "mid", "fast"], fns: ["verse", "intro", "breakdown", "instrumental", "outro"], needs: ["bass"], from: [{ sheet: "children", looks: ["tide", "float"] }, { sheet: "becoming-insane", looks: ["lead"] }], note: "pools of light on the crowd from the house trusses swelling with each bass note, the pipes behind the band, the lead's keys over the crowd" },
    roles: { "house#1": r(0.32, "floor", 10, "primary", { zoom: 24, alt: "at-stage" }), "house#2": r(0.26, "floor", 10, "primary", { zoom: 24, alt: "at-stage" }), pipes: r(0.18, "sky", 10, "secondary", { zoom: 8 }), frame: r(0.18, "at-stage", 4, "primary", { zoom: 8 }), legs: r(0.07, "cross-room", 0, "accent"), upper: r(0.16, "sky", 8, "night"), "stage-lasers": lz(0.5, "over-crowd", ["keyboard"], ["accent"], { keys: "lead" }) },
    variants: [{ pipes: { job: "over-crowd", fan: 12 }, upper: { job: "over-crowd", fan: 14 } }],
    camera: { preset: "wide", creep: true }, wall: ["stars", "aurora", "roll-lead", "tide", "constellation", "contour", "byline"], wallLevel: 0.6, transition: 4, fade: 4, haze: 0.034, motion: ["pulse", "sway", "wave", "sweep", "keys", "level"],
  },
  {
    id: "night", kind: "frame",
    tags: { classes: ["slow", "mid", "fast", "frantic"], fns: ["breakdown", "intro", "bridge"], from: [{ sheet: "becoming-insane", looks: ["breakdown"] }, { sheet: "sandstorm", looks: ["night", "dunes"] }, { sheet: "children", looks: ["float"] }], note: "the breakdown: subtracted to one shaft to the sky and a sheet over the crowd in the night colour, still; the wall leads" },
    roles: { upper: r(0.3, "sky", 0, "night"), wash: r(0.15, "floor", 4, "night", { alt: "at-stage" }), frame: r(0.12, "at-stage", 4, "night", { zoom: 8 }), "house-shafts": r(0.02, "cross-room", 0, "white"), "high-lasers": lz(0.15, "sky", ["fan"], ["night"]), "stage-lasers": lz(0.2, "over-crowd", ["wide-sheet", "cone"], ["night", "white"]), "deck-lasers": lz(0.16, "sky", ["fan"], ["accent"]) },
    variants: [{ upper: { job: "over-crowd", fan: 10 } }, { wash: { job: "at-stage" }, frame: { job: "floor", fan: 0 } }],
    camera: { preset: "wide", creep: true }, wall: ["waveform", "spiro", "aurora", "rain", "rose", "contour", "ribbon", "marquee"], wallLevel: 0.45, transition: 4, fade: 6, haze: 0.04, motion: ["level", "ripple", "accent", "beam-step"],
  },
  {
    id: "white-out", kind: "frame",
    tags: { classes: ["still", "slow", "mid", "fast"], fns: ["bridge", "break", "breakdown"], from: [{ sheet: "someone-like-you", looks: ["bridge"] }, { sheet: "losing-my-religion", looks: ["break"] }], note: "the colour drops out: white shafts to the sky and white legs across the room pounding with the chords, the singer lit from behind the audience, the lead's keys white" },
    roles: { frame: r(0, "at-stage", 4, "white", { zoom: 8 }), wash: r(0.45, "at-stage", 4, "white"), shafts: r(0.6, "sky", 0, "white"), legs: r(0.4, "cross-room", 0, "white"), "house#3": r(0.4, "at-stage", 8, "white", { zoom: 10 }), spot: r(0.35, "at-stage", 6, "white", { zoom: 10 }), "deck-lasers": lz(0.2, "sky", ["keys-low"], ["white"], { keys: "lead" }) },
    camera: { preset: "wide", creep: true }, wall: ["frame", "rain", "harp"], wallLevel: 0.3, transition: 4, fade: 4, haze: 0.035, motion: ["pulse", "accent", "keys", "level"],
  },
  {
    id: "candle", kind: "frame",
    tags: { classes: ["still", "slow"], fns: ["breakdown", "bridge", "intro", "outro"], from: [{ sheet: "someone-like-you", looks: ["hush"] }], note: "one candle: the singer's wash alone, the pipes at a glimmer, the lead's chords held as constellations on the deck; the wall leads with the voice" },
    roles: { wash: r(0.3, "at-stage", 4, "warm"), pipes: r(0.05, "sky", 8, "primary", { zoom: 10 }), "deck-lasers": lz(0.13, "sky", ["keys-low"], ["secondary"], { keys: "lead" }) },
    camera: { preset: "low", creep: true }, wall: ["waveform", "ribbon", "rose", "byline"], wallLevel: 0.45, transition: 4, fade: 8, haze: 0.03, motion: ["accent", "keys", "level"],
  },
  {
    id: "riser", kind: "frame",
    tags: { classes: ["mid", "fast", "frantic"], fns: ["build"], from: [{ sheet: "becoming-insane", looks: ["build"] }, { sheet: "sandstorm", looks: ["build"] }, { sheet: "children", looks: ["build"] }, { sheet: "sk8er-boi", looks: ["riser"] }], note: "the build: the heads already at the drop's places with their fans closed, dim and whitening; the stage lasers' cones come in for the last bars" },
    roles: { frame: r(0.16, "floor", 0, "primary", { zoom: 6 }), wash: r(0.08, "floor", 4, "primary"), backlight: r(0.12, "sky", 0, "secondary"), pipes: r(0.1, "sky", 0, "white"), legs: r(0.14, "cross-room", 0, "accent"), house: r(0, "at-stage", 0, "white"), "house#3": r(0, "over-crowd", 0, "primary"), upper: r(0, "over-crowd", 0, "white"), shafts: r(0, "sky", 0, "white"), "stage-lasers": lz(0, "over-crowd", ["cone"], ["primary", "white"]), "high-lasers": lz(0, "sky", ["fan"], ["secondary"]), "deck-lasers": lz(0.3, "sky", ["fan"], ["primary"]) },
    camera: { preset: "wide", creep: true }, wall: ["warp", "tunnel", "rings", "twist", "letters"], wallLevel: 0.55, transition: 4, fade: 2, haze: 0.04, motion: ["pulse", "level", "colour", "fill", "spin", "converge", "strobe"],
  },
  {
    id: "black", kind: "hold",
    tags: { classes: ["mid", "fast", "frantic"], fns: ["hole"], from: [{ sheet: "becoming-insane", looks: ["hole"] }, { sheet: "sk8er-boi", looks: ["riser"] }], note: "the hole: black, while the heads travel to the drop's places in the dark" },
    roles: { "@spots": r(0), "@washes": r(0), "@beams": r(0), "@lasers": r(0) },
    wall: null, transition: 2, fade: 0, motion: ["strobe", "level"],
  },
  {
    id: "white-hold", kind: "hold",
    tags: { classes: ["mid", "fast", "frantic"], fns: ["break"], needs: ["kit"], from: [{ sheet: "sk8er-boi", looks: ["break"] }], note: "the band stops and the drums play alone: everything holds where it stands and goes white at a floor, the lasers out" },
    roles: { frame: r(0.45, undefined, undefined, "white"), wash: r(0.3, undefined, undefined, "white"), "house#1": r(0.45, undefined, undefined, "white"), "house#2": r(0.45, undefined, undefined, "white"), backlight: r(0.45, undefined, undefined, "white"), pipes: r(0.5, undefined, undefined, "white"), legs: r(0.45, undefined, undefined, "white"), upper: r(0), "house#3": r(0), shafts: r(0), spot: r(0), "house-shafts": r(0), "@lasers": r(0) },
    wall: ["kick"], wallLevel: 0.18, transition: 2, fade: 0, motion: ["strobe", "chase", "pulse"],
  },
  {
    id: "glimmer", kind: "hold",
    tags: { classes: ["slow", "mid", "fast", "frantic"], fns: ["break", "hole"], from: [{ sheet: "becoming-insane", looks: ["gap"] }, { sheet: "sk8er-boi", looks: ["hold"] }, { sheet: "children", looks: ["gap", "turn"] }], note: "a bar where the music drops out: everything lit falls to a glimmer where it stands; a lick plays on single beams" },
    roles: { frame: r(0.12), wash: r(0.3), backlight: r(0.12), upper: r(0.1), legs: r(0.1), house: r(0.1), pipes: r(0.12), spot: r(0.1), shafts: r(0), "house-shafts": r(0), "@lasers": r(0) },
    wall: null, transition: 2, fade: 0, motion: ["keys", "chase", "strobe", "level"],
  },
  {
    id: "from-above", kind: "frame",
    tags: { classes: ["mid", "fast", "frantic"], fns: ["instrumental", "chorus"], from: [{ sheet: "sk8er-boi", looks: ["inst"] }], note: "the guitar break: the frame down on the deck, two house trusses out over the heads and the back one at the stage, the shafts across the room, spinning cones over the crowd, a canopy of lines over the heads from the ceiling (from the side walls until the owner rested those lasers, 2026-11-09)" },
    roles: { frame: r(0.7, "floor", 12, "primary", { zoom: 10 }), wash: r(0.4, "floor", 6, "primary"), "house#1": r(0.7, "over-crowd", 12, "white"), "house#2": r(0.6, "over-crowd", 10, "white"), "house#3": r(0.5, "at-stage", 8, "primary"), backlight: r(0.6, "at-stage", 8, "white"), upper: r(0.6, "sky", 20, "primary"), pipes: r(0.6, "sky", 12, "white"), legs: r(0.6, "cross-room", 0, "primary"), shafts: r(0.6, "cross-room", 0, "white"), "house-shafts": r(0.4, "at-stage", 0, "white"), "stage-lasers": lz(0.55, "over-crowd", ["cone", "fan", "wide-sheet"], ["primary"]), "house-lasers": lz(0.45, "over-crowd", ["canopy"], ["primary", "white"]), "deck-lasers": lz(0.45, "sky", ["fan", "pillars", "sheets"], ["white"]) },
    variants: [{ "house#1": { job: "floor", fan: 12, alt: "at-stage" }, "house#2": { job: "floor", fan: 10, alt: "at-stage" } }],
    camera: { preset: "wide", creep: true }, wall: ["rings", "kaleido", "drums", "circuit", "cover-kaleido"], wallLevel: 0.2, transition: 2, fade: 1, haze: 0.04, motion: ["pulse", "wave", "circle", "can-can", "chase", "colour", "beam-walk", "spin"],
  },
  {
    id: "lead-out", kind: "frame",
    tags: { classes: ["mid", "fast", "frantic"], fns: ["instrumental", "chorus", "verse"], needs: ["lead"], from: [{ sheet: "becoming-insane", looks: ["lead"] }, { sheet: "children", looks: ["lead"] }], note: "the lead out over the audience: its notes across the house on the stage lasers, the house trusses throwing pools on the crowd in the primary, the frame over the heads in white" },
    roles: { frame: r(0.55, "over-crowd", 12, "white", { zoom: 10 }), wash: r(0.45, "at-stage", 4, "primary"), "house#1": r(0.6, "floor", 10, "primary", { alt: "at-stage" }), "house#2": r(0.5, "floor", 10, "primary", { alt: "at-stage" }), "house#3": r(0.4, "at-stage", 8, "white"), backlight: r(0.5, "at-stage", 8, "white"), legs: r(0.5, "cross-room", 0, "white"), pipes: r(0.5, "over-crowd", 14, "primary"), spot: r(0.4, "at-stage", 4, "primary"), "stage-lasers": lz(0.45, "over-crowd", ["keyboard"], ["primary"], { keys: "lead" }) },
    variants: [{ frame: { job: "floor", fan: 10 }, pipes: { job: "sky", fan: 12 } }],
    camera: { preset: "mid", creep: true }, wall: ["roll-lead", "drums", "roll", "harp", "constellation"], wallLevel: 0.6, transition: 2, fade: 1, haze: 0.035, motion: ["pulse", "accent", "wave", "circle", "can-can", "chase", "keys", "spin"],
  },
  {
    id: "canopy", kind: "frame",
    tags: { classes: ["slow", "mid"], fns: ["verse", "breakdown", "bridge", "instrumental"], from: [{ sheet: "losing-my-religion", looks: ["strings"] }, { sheet: "children", looks: ["strings"] }], note: "the strings: a canopy over the heads from the high truss, the singer in a spotlight from behind the audience, the voice's melody high over the house, the deck a low horizon" },
    roles: { spot: r(0.45, "at-stage", 0, "warm", { zoom: 5 }), wash: r(0.25, "at-stage", 4, "warm"), pipes: r(0.3, "over-crowd", 12, "accent", { zoom: 10 }), upper: r(0.3, "over-crowd", 14, "accent"), frame: r(0.22, "at-stage", 4, "primary", { zoom: 8 }), legs: r(0.08, "cross-room", 0, "accent"), "high-lasers": lz(0.26, "over-crowd", ["keyboard"], ["warm"], { keys: "voice" }), "deck-lasers": lz(0.22, "sky", ["horizon"], ["accent"]) },
    camera: { preset: "mid", creep: true }, wall: ["aurora", "contour", "rose", "ribbon", "harp"], wallLevel: 0.5, transition: 4, fade: 8, haze: 0.034, motion: ["wave", "pulse", "accent", "keys", "beam-walk", "ripple", "level"],
  },
  {
    id: "anthem", kind: "frame",
    tags: { classes: ["mid", "fast", "frantic"], fns: ["build", "chorus", "bridge"], needs: ["voice"], from: [{ sheet: "becoming-insane", looks: ["anthem"] }, { sheet: "losing-my-religion", looks: ["climb"] }], note: "a long sung climb: the singer held in gold, the voice's melody walking across the house on the stage lasers, one element joining at a time until everything gathers at a point" },
    roles: { frame: r(0.45, "at-stage", 3, "primary", { zoom: 5 }), wash: r(0.4, "at-stage", 4, "primary"), spot: r(0.3, "at-stage", 3, "warm"), backlight: r(0.3, "sky", 0, "primary"), pipes: r(0.3, "sky", 8, "primary"), "house#1": r(0, "over-crowd", 10, "primary"), "house#2": r(0, "over-crowd", 10, "primary"), "house#3": r(0, "at-stage", 8, "warm"), upper: r(0, "sky", 12, "primary"), "stage-lasers": lz(0.35, "over-crowd", ["keyboard"], ["primary"], { keys: "voice" }) },
    camera: { preset: "mid", creep: true }, wall: ["roll", "tunnel", "ribbon", "twist", "echo"], wallLevel: 0.8, transition: 4, fade: 4, haze: 0.035, motion: ["pulse", "accent", "wave", "level", "keys", "converge", "chase", "strobe"],
  },
  {
    id: "red-horizontal", kind: "frame",
    tags: { classes: ["fast", "frantic"], fns: ["instrumental", "drop", "breakdown"], needs: ["lead"], from: [{ sheet: "becoming-insane", looks: ["guitar"] }], note: "the anti-drop: everything horizontal and still in one deep colour, the shafts across the room, the lead's chugs as sheets from the deck; the wall leads with the waveform" },
    roles: { shafts: r(0.8, "cross-room", 0, "primary"), "house-shafts": r(0.6, "at-stage", 0, "primary"), legs: r(0.5, "cross-room", 0, "primary"), pipes: r(0.55, "over-crowd", 12, "primary"), frame: r(0.45, "floor", 8, "primary", { zoom: 8 }), wash: r(0.35, "at-stage", 4, "primary"), "deck-lasers": lz(0.55, "sky", ["sheets"], ["primary"], { keys: "lead" }) },
    camera: { preset: "wide", creep: true }, wall: ["waveform", "booms", "tide"], wallLevel: 0.7, transition: 2, fade: 0, haze: 0.04, motion: ["pulse", "keys", "level"],
  },
  {
    id: "gather", kind: "frame",
    tags: { classes: ["still", "slow", "mid", "fast", "frantic"], fns: ["outro"], from: [{ sheet: "someone-like-you", looks: ["outro"] }, { sheet: "losing-my-religion", looks: ["outro"] }, { sheet: "children", looks: ["outro"] }, { sheet: "becoming-insane", looks: ["outro", "coda"] }], note: "the ending: the opening's columns back in the intro's colour, the lead's keys up, the title again; the heads lift and gather at a point in the air and fade over the ring-out" },
    roles: { frame: r(0.25, "at-stage", 4, "primary", { zoom: 8 }), wash: r(0.15, "at-stage", 4, "warm"), pipes: r(0.15, "sky", 6, "primary", { zoom: 10 }), "deck-lasers": lz(0.24, "sky", ["keys-low"], ["secondary"], { keys: "lead" }) },
    camera: { preset: "wide", creep: true }, wall: ["title-end"], wallLevel: 0.9, transition: 4, fade: 8, haze: 0.03, motion: ["converge", "level", "keys", "sway", "pulse"],
  },
  {
    id: "last-hit", kind: "frame",
    tags: { classes: ["mid", "fast", "frantic"], fns: ["outro"], needs: ["kit"], from: [{ sheet: "sandstorm", looks: ["end"] }, { sheet: "sk8er-boi", looks: ["outro"] }], note: "the last hit: white on everything at the stage, the blinders, falling away over a bar and a half; the title" },
    roles: { frame: r(0.9, "at-stage", 6, "white", { zoom: 8 }), wash: r(0.5, "at-stage", 4, "white"), backlight: r(0.7, "at-stage", 6, "white"), upper: r(0.6, "at-stage", 6, "white"), pipes: r(0.7, "sky", 6, "white"), legs: r(0.6, "at-stage", 0, "white"), shafts: r(0.7, "sky", 0, "white"), house: r(0.8, "at-stage", 6, "white"), "house-shafts": r(0.6, "at-stage", 0, "white"), spot: r(0.5, "at-stage", 4, "white"), "deck-lasers": lz(0.4, "sky", ["fan"], ["primary"]) },
    camera: { preset: "wide" }, wall: ["title-end"], wallLevel: 0.95, transition: 1, fade: 0, haze: 0.035, motion: ["level", "strobe"],
  },
];

export const LOOK_BY_ID: Record<string, LibLook> = Object.fromEntries(LOOKS.map((l) => [l.id, l]));
