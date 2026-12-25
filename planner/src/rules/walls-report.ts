// What the generated shows put on the wall: each analysed track's programmes in song order, at a seed (the track's own
// by default) or several, with and without its album art. For checking the wall's pools by eye and in tests.
//   node src/rules/walls-report.ts                  every track, its own seed, as the work dir has art
//   node src/rules/walls-report.ts --seeds 8        ... and how often each programme appears over 8 seeds
import fs from "node:fs";
import path from "node:path";
import { loadMap, REPO } from "../reading/keys.ts";
import { generateShow } from "./index.ts";
import { hasCover } from "../library/cover.ts";

/** The wall programmes a sheet shows, in order: [bar, programme, how] (the look's, a cue's). */
export function wallsOf(sheet: Record<string, unknown>): [number, string, string][] {
  const looks = sheet.looks as Record<string, { wall?: { programme?: string; cover?: string } }>;
  const out: [number, string, string][] = [];
  const progs = sheet.programmes as Record<string, { params?: { programme?: string } }>;
  for (const s of sheet.sections as { bar: number; look: string; programmes?: Record<string, string[]> }[]) {
    const w = looks[s.look]?.wall; if (w?.programme) out.push([s.bar, w.programme === "title" && w.cover ? `title+cover:${w.cover}` : w.programme, "look"]);
    // a dissolving cut's wall arrives as a programme on beat 2
    for (const n of s.programmes?.wall ?? []) { const p = progs[n.replace(/@\d+$/, "")]?.params?.programme; if (p) out.push([s.bar, p, "after"]); }
  }
  for (const c of sheet.cues as { bar: number; fixtures: string[]; params: Record<string, unknown> }[]) if (c.fixtures[0] === "wall" && typeof c.params.programme === "string") out.push([c.bar, c.params.programme === "title" && c.params.cover ? `title+cover:${c.params.cover}` : c.params.programme === "cover" ? `cover(${c.params.sides})` : c.params.programme, "cue"]);
  return out.sort((a, b) => a[0] - b[0]);
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, "/").replace(/^\/?/, "/")}` || process.argv[1]?.endsWith("walls-report.ts")) {
  const args = process.argv.slice(2);
  const seeds = Number(args[args.indexOf("--seeds") + 1] ?? 0) || 0;
  const slugs = fs.readdirSync(path.join(REPO, "maps")).filter((f) => /^[a-z0-9-]+\.json$/.test(f)).map((f) => f.slice(0, -5));
  const count = new Map<string, number>();
  for (const slug of slugs) {
    const map = loadMap(slug)!;
    const cover = hasCover(slug);
    for (let k = 0; k <= seeds; k++) {
      const out = generateShow(map, { cover, ...(k ? { seed: k * 7919 } : {}) });
      const w = wallsOf(out.sheet);
      for (const [, p] of w) count.set(p, (count.get(p) ?? 0) + 1);
      if (k === 0) console.log(`${slug}${cover ? " (art)" : ""}: ${w.map(([b, p]) => `${b}:${p}`).join("  ")}`);
    }
  }
  if (seeds) console.log([...count.entries()].sort((a, b) => b[1] - a[1]).map(([p, n]) => `${p} ${n}`).join(", "));
}
