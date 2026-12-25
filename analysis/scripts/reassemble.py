"""Re-assemble song maps from their cached stage records, after a change to the map builder (no model runs; under a
second a map). A map is the repo's (maps/, the eval set) or the library's (<work_root>/library/maps), where a cache
entry of the same slug exists.

    python scripts/reassemble.py all                          # in memory: which maps a rebuild changes, and where
    python scripts/reassemble.py <slug> [<slug> ...]          # the same for these
    python scripts/reassemble.py <slug> [<slug> ...] --write  # write them: the builder's own writer, the eval sidecar too

`all` is never written: name the maps, once the check has said what changes in each. When and where a map was built
(`generated_at` and the like) is left out of the comparison. Not while the player imports: the importer writes maps too.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from refract_analysis import cache  # noqa: E402
from refract_analysis.cli import assemble_track  # noqa: E402
from refract_analysis.config import MAPS_DIR, work_root  # noqa: E402
from refract_analysis.reads import read_json  # noqa: E402
from refract_analysis.songmap import assemble  # noqa: E402

WHEN = ("generated_at", "machine", "finished_at", "started_at", "runtime_s", "wall_s")


def timeless(x):
    """A map without the fields that say when and where it was built."""
    if isinstance(x, dict):
        return {k: timeless(v) for k, v in x.items() if k not in WHEN}
    if isinstance(x, list):
        return [timeless(v) for v in x]
    return x


def changes(old: dict, new: dict) -> list[str]:
    """What a rebuild changes, a line a layer: the top-level keys that differ, each lane's count where it does."""
    out = []
    for k in sorted(set(old) | set(new)):
        if old.get(k) == new.get(k):
            continue
        if k != "parts":
            out.append(k)
            continue
        for lane in sorted(set(old["parts"]) | set(new["parts"])):
            a, b = old["parts"].get(lane), new["parts"].get(lane)
            if a == b:
                continue
            n = lambda p: len((p or {}).get("events") or (p or {}).get("notes") or [])  # noqa: E731
            out.append(f"parts.{lane} ({n(a)} -> {n(b)})" if n(a) != n(b) else f"parts.{lane}")
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("slugs", nargs="+", help="the maps' slugs, or `all` (a check only)")
    ap.add_argument("--write", action="store_true")
    a = ap.parse_args()
    root = work_root()
    by_slug = {e["slug"]: e for e in cache.entries(root)}
    everything = a.slugs == ["all"]
    if everything and a.write:
        sys.exit("`all` is a check: name the maps to write")
    slugs = sorted(by_slug) if everything else a.slugs
    same = changed = 0
    for slug in slugs:
        path = next((p for p in (MAPS_DIR / f"{slug}.json", root / "library" / "maps" / f"{slug}.json") if p.exists()), None)
        entry = by_slug.get(slug)
        if not path or not entry:
            if not everything:
                print(f"{slug}: no {'map' if entry else 'cache entry'}")
            continue
        on_disk = read_json(path)
        profile = on_disk.get("track", {}).get("analysis_profile") or "medium"
        ctx = cache.context_for_entry(root, entry)
        try:
            rebuilt = json.loads(json.dumps(assemble(ctx, profile)[0]))
        except (RuntimeError, SystemExit) as e:
            print(f"{slug}: not assembled: {e}")
            continue
        what = changes(timeless(on_disk), timeless(rebuilt))
        if not what:
            same += 1
            if not everything:
                print(f"{slug}: the rebuilt map is the map on disk")
            continue
        changed += 1
        print(f"{slug}: {', '.join(what)}")
        back = (rebuilt.get("provenance") or {}).get("kit_returns")
        for r in (back or {}).get("returns", []):
            print(f"    the kit back late: {r['start']:.2f}-{r['end']:.2f} s {r['hits']} after {r['quiet_s']} s of rest, the lanes {r['late_s']} s later")
        if a.write:
            assemble_track(ctx, profile, path)
            if timeless(read_json(path)) != timeless(rebuilt):
                sys.exit(f"{slug}: the map written does not read back as built: {path}")
    print(f"{same} the same, {changed} {'written' if a.write else 'would change'}")


if __name__ == "__main__":
    main()
