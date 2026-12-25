// plan(map, seed) -> cue sheet. A pure function of its two inputs: two calls give byte-identical sheets, and
// the seed reaches only structural choices (which element of a section enters first, which palette variant).
import type { Cue, CueSheet } from "./cues.ts";
import type { SongMap } from "./map.ts";
import { BeatGrid } from "./grid.ts";
import { FIXTURE_CLASSES } from "./fixtures.ts";
import { makeRng } from "./seed.ts";
import { planStructure } from "./structure.ts";
import { planPulse } from "./pulse.ts";
import { runGates } from "./gates.ts";

export const PLANNER_NAME = "refract-planner";
export const PLANNER_VERSION = "0.1.0";

const ACTION_ORDER: Record<string, number> = { colour: 0, aim: 1, laser: 1, intensity: 2, wall: 3, haze: 4, pulse: 5, texture: 6, accent: 7, camera: 8 };
const LAYER_ORDER: Record<string, number> = { structure: 0, pulse: 1, camera: 2 };

export function plan(map: SongMap, seed = 0): CueSheet {
  const major = String(map.schema_version ?? "").split(".")[0];
  if (major !== "1") throw new Error(`planner v0 reads schema 1.x song maps, got "${map.schema_version}"`);
  if (!map.grid?.bars?.length) throw new Error("the map has no bars");
  const grid = new BeatGrid(map.grid.bars);
  const gridded = map.grid.bars.filter((b) => grid.has(b.i));
  if (!gridded.length) throw new Error("the map has no bar with beats");

  const rng = makeRng(seed);
  const structure = planStructure(map, grid, rng);
  const pulse = planPulse(map, grid, structure.slowBars);

  const byTime = (a: Cue, b: Cue) =>
    grid.timeAt(a.bar, a.beat) - grid.timeAt(b.bar, b.beat)
    || (LAYER_ORDER[a.layer ?? ""] ?? 9) - (LAYER_ORDER[b.layer ?? ""] ?? 9)
    || (ACTION_ORDER[a.action] ?? 9) - (ACTION_ORDER[b.action] ?? 9)
    || a.fixtures.join().localeCompare(b.fixtures.join());
  const cues = [...structure.cues, ...pulse.cues].sort(byTime);
  const camera = [...structure.camera].sort(byTime);

  const sheet: CueSheet = {
    schema_version: "cues-0.1",
    track: map.track.slug,
    map: `maps/${map.track.slug}.json`,
    map_schema: map.schema_version,
    map_sha256: map.track.source_sha256 ?? null,
    planner: { name: PLANNER_NAME, version: PLANNER_VERSION, seed },
    bars: [gridded[0].i, gridded[gridded.length - 1].i],
    fixture_classes: [...FIXTURE_CLASSES],
    look: { haze: structure.looks[0]?.haze ?? 0.03, bloom: 0.5, exposure: 1.0, power: 40, laser_power: 12, phase_g: 0.3 },
    looks: structure.looks,
    camera,
    cues,
    warnings: structure.warnings,
  };
  runGates(sheet, map);
  return sheet;
}
