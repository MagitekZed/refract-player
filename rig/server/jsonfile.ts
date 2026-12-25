// The player's small JSON files (the library, the playlists, the import queue): read so a damaged read cannot pass for
// the file (on the owner's machine a read from the O: drive that misses the OS cache has come back damaged; the
// analysis verifies its reads the same way, analysis/refract_analysis/reads.py), and written whole or not at all (a
// temporary file renamed over the old one, with a retry: writes to that drive fail now and then with EINVAL).
import fs from "node:fs";
import path from "node:path";

const sleep = (ms: number) => { const until = Date.now() + ms; while (Date.now() < until) { /* a few milliseconds, synchronously: these files are tiny and rarely written */ } };

/** A file's text, read until two reads in a row agree. */
export function readTextVerified(file: string, tries = 4): string {
  let last: string | null = null;
  for (let k = 0; k < tries; k++) {
    const s = fs.readFileSync(file, "utf-8");
    if (last !== null && s === last) return s;
    last = s;
  }
  return last ?? "";
}

/** The JSON in a file, or `fallback` when the file is missing; a file that will not parse is read again, then is an error. */
export function readJson<T>(file: string, fallback: T): T {
  if (!fs.existsSync(file)) return fallback;
  let err: unknown;
  for (let k = 0; k < 3; k++) {
    // (a file saved by Notepad or PowerShell may begin with a byte-order mark)
    try { return JSON.parse(readTextVerified(file).replace(/^\uFEFF/, "")) as T; } catch (e) { err = e; sleep(20); }
  }
  throw new Error(`${file} does not parse as JSON: ${(err as Error)?.message ?? err}`);
}

/** Write JSON whole: a temporary file beside the target, renamed over it. */
export function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const text = JSON.stringify(value, null, 1) + "\n";
  const tmp = `${file}.${process.pid}.tmp`;
  let err: unknown;
  for (let k = 0; k < 6; k++) {
    try {
      fs.writeFileSync(tmp, text, "utf-8");
      fs.renameSync(tmp, file);
      return;
    } catch (e) { err = e; sleep(40 * (k + 1)); }
  }
  try { fs.rmSync(tmp, { force: true }); } catch { /* nothing to clean */ }
  throw new Error(`could not write ${file}: ${(err as Error)?.message ?? err}`);
}
