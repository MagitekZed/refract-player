// JSON with one cue (and one look block) per line, so a sheet diffs per cue.
import type { CueSheet } from "./cues.ts";

export function serializeSheet(sheet: CueSheet): string {
  const lines: string[] = ["{"];
  const keys = Object.keys(sheet) as (keyof CueSheet)[];
  keys.forEach((k, i) => {
    const v = sheet[k];
    const last = i === keys.length - 1 ? "" : ",";
    if (Array.isArray(v) && (k === "cues" || k === "camera" || k === "looks")) {
      if (!v.length) { lines.push(`  ${JSON.stringify(k)}: []${last}`); return; }
      lines.push(`  ${JSON.stringify(k)}: [`);
      v.forEach((item, j) => lines.push(`    ${JSON.stringify(item)}${j === v.length - 1 ? "" : ","}`));
      lines.push(`  ]${last}`);
    } else {
      lines.push(`  ${JSON.stringify(k)}: ${JSON.stringify(v)}${last}`);
    }
  });
  lines.push("}");
  return lines.join("\n") + "\n";
}
