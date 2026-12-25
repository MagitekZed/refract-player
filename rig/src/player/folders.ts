// Paths as the "add music" browser handles them. The page holds a folder's path as the server spelled it (Windows:
// `O:\Music\Artist`; elsewhere `/home/me/music`) and works out from it the steps of the way there, whether one path is
// inside another, and which row of a folder leads back to where the listener came from.

/** A path for comparing: one kind of slash, none trailing, lower case (Windows names do not tell case apart, and the
 *  library may hold a path written with either slash). */
export const norm = (p: string): string => p.replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();

const sepOf = (p: string): string => (p.includes("\\") || /^[A-Za-z]:/.test(p) ? "\\" : "/");

/** A folder's child by name ("" is the list of drives: a drive is its own path). */
export function child(dir: string, name: string): string {
  if (!dir) return name;
  return dir.replace(/[\\/]+$/, "") + sepOf(dir) + name;
}

/** Is `p` inside the folder `dir`, at any depth? (A neighbour whose name starts the same is not: `Music2` is not in
 *  `Music`.) Everything is inside "", the list of drives. */
export function isUnder(p: string, dir: string): boolean {
  const d = norm(dir);
  return !d ? !!norm(p) : norm(p).startsWith(d + "\\");
}

/** The steps of the way to a folder, each with its own path: `O:\Music\Artist` is O: / Music / Artist. */
export function crumbs(p: string): { name: string; path: string }[] {
  if (!p) return [];
  const out: { name: string; path: string }[] = [];
  let rest = p, at = "";
  // a network share is one step: \\server\share
  const share = /^\\\\[^\\/]+[\\/][^\\/]+/.exec(p);
  if (share) { at = share[0]; out.push({ name: at, path: at }); rest = p.slice(at.length); }
  for (const part of rest.split(/[\\/]+/).filter(Boolean)) {
    at = out.length ? child(at, part) : sepOf(p) === "/" ? "/" + part : part + "\\";
    out.push({ name: part, path: at });
  }
  return out;
}

/** Going up from the folder `from` to `to`, a folder above it: the row of `to` that leads back toward `from`, as `to`
 *  lists it (a folder's name; in the list of drives, the drive). Null where `to` is not above `from`. The list keeps
 *  its place by it: the owner, 2026-11-12, "when going back up a folder step, try and keep the same spot in the list
 *  instead of snapping back to the top". */
export function stepBack(to: string, from: string): string | null {
  if (!from || norm(to) === norm(from) || !isUnder(from, to)) return null;
  const way = crumbs(from), at = crumbs(to).length;
  if (!way[at]) return null;
  return at === 0 ? way[0].path : way[at].name;
}
