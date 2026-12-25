"""Add the voice layer (schema 1.2) to song maps already made: run the voice stage on each song's cache entry (its record
kept like any stage's) and write its `voice` into the map in place, with `schema_version` 1.2 and the layer's
provenance; every other layer is left as it was (re-assembling would re-make a map with today's assembler). The
library's maps (<work_root>/library/maps) and the repo's (maps/), where a cache entry of the same slug exists.

    python scripts/voice_backfill.py [--dry-run] [slug ...]
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from refract_analysis import cache  # noqa: E402
from refract_analysis.cli import run_stage  # noqa: E402
from refract_analysis.config import MAPS_DIR, work_root  # noqa: E402
from refract_analysis.reads import read_json  # noqa: E402
from refract_analysis.songmap import _write_toplevel_json  # noqa: E402


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("slugs", nargs="*")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    root = work_root()
    maps = sorted((root / "library" / "maps").glob("*.json")) + sorted(MAPS_DIR.glob("*.json"))
    maps = [p for p in maps if p.name.count(".") == 1 and (not a.slugs or p.stem in a.slugs)]
    done: dict[str, dict | None] = {}
    for path in maps:
        slug = path.stem
        if slug not in done:
            e = cache.find(root, slug)
            if not e:
                print(f"  {slug}: no cache entry")
                done[slug] = None
                continue
            ctx = cache.context_for_entry(root, e)
            rec = read_json(ctx.stage_json("voice")) if ctx.stage_json("voice").exists() else {}
            if rec.get("status") != "ok" and not a.dry_run:
                rec = run_stage(ctx, "voice", "cpu")
            done[slug] = rec if rec.get("status") == "ok" else None
        rec = done[slug]
        if not rec:
            continue
        data = rec["data"]
        m = read_json(path)
        voice = {"female": data["female"], "windows": data["windows"]} if data.get("female") is not None else None
        print(f"{'(dry) ' if a.dry_run else ''}{path.parent.name}/{slug}: female {data.get('female')}")
        if a.dry_run:
            continue
        m["voice"] = voice
        m["schema_version"] = "1.2"
        prov = m.setdefault("provenance", {}).setdefault("layers", {})
        prov["voice"] = {"stage": "voice", "status": "ok", "model": rec.get("model"), "stage_version": rec.get("stage_version"),
                         "finished_at": rec.get("finished_at"), "added_by": "scripts/voice_backfill.py"}
        tiers = m.get("tiers")
        if isinstance(tiers, dict):
            tiers["voice"] = "prior"
        # (the assembler's own writer: a layer a line, so the map diffs by layer; to a side file, then into place)
        part = path.with_name(path.name + ".part")
        _write_toplevel_json(part, m)
        part.replace(path)


main()
