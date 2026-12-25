"""Owner verdicts: `maps/<slug>.verdicts.json`, written by the viewer, read by the assembler.

    {
      "schema_version": "1.0-verdicts",
      "slug": "one",
      "lanes": {
        "<lane>": {
          "*":                 {"verdict": "ok"|"bad", "source": "<alternate>", "note": "...", "at": "...", "profile": "..."},
          "<label>@<start>":   {"verdict": "ok"|"bad", "source": "<alternate>", "note": "...", ...}
        }
      }
    }

A lane is any lane the viewer draws: a part (kick, snare, hihat, toms, cymbals, bass, guitar, piano,
other, vocals) or a layer (grid, structure, harmony, moments). The key "*" is the whole song; a
section key is the section's label and start time to one decimal ("chorus@75.9"), which survives a
re-assembly as long as the structure layer does not move.

An entry rates the lane as the owner saw it: with `source` set, the alternate of that name (from the
eval sidecar) was showing; without it, the map's own lane. What the assembler does with them:
- an "ok" entry for "*" with a `source` picks that source for the whole song (what
  pilot/kit_overrides.json did for kit pieces; now any lane, any alternate);
- an "ok" entry for a section with a `source` splices that alternate's events into the lane there;
- a "bad" entry changes nothing by itself (there is no better source named); it is recorded;
- every entry is summarised on the lane (`verdicts.ok` / `verdicts.bad` section keys) and in
  `provenance.verdicts`, so a consumer can trust a lane less where the owner marked it wrong.
The moment thresholds and the fallback rules are tuned against these files, never against theory.
"""
from __future__ import annotations

import json
from pathlib import Path

from .config import MAPS_DIR
from .reads import read_json

SCHEMA = "1.0-verdicts"
LAYER_LANES = ("grid", "structure", "harmony", "moments")


def path_for(slug: str, maps_dir: Path = MAPS_DIR) -> Path:
    return maps_dir / f"{slug}.verdicts.json"


def section_key(section: dict) -> str:
    return f"{section['label']}@{float(section['start']):.1f}"


class Verdicts:
    def __init__(self, data: dict | None, path: Path | None = None):
        self.data = data or {}
        self.path = path
        self.lanes: dict[str, dict[str, dict]] = self.data.get("lanes") or {}

    @classmethod
    def load(cls, slug: str, maps_dir: Path = MAPS_DIR) -> "Verdicts":
        p = path_for(slug, maps_dir)
        if not p.exists():
            return cls(None, p)
        try:
            return cls(read_json(p), p)
        except json.JSONDecodeError as e:
            print(f"[verdicts] {p} is not valid JSON ({e}); ignored", flush=True)
            return cls(None, p)

    def __bool__(self) -> bool:
        return any(self.lanes.values())

    def entry(self, lane: str, key: str) -> dict | None:
        return (self.lanes.get(lane) or {}).get(key)

    def source_override(self, lane: str) -> tuple[str | None, dict | None]:
        """The whole-song source for a lane, if the owner marked one ok."""
        e = self.entry(lane, "*")
        if e and e.get("source") and e.get("verdict") == "ok":
            return e["source"], e
        return None, None

    def section_sources(self, lane: str) -> list[tuple[str, str, dict]]:
        """[(section key, source, entry)] for the sections where the owner marked another source ok."""
        out = []
        for key, e in (self.lanes.get(lane) or {}).items():
            if key != "*" and e.get("source") and e.get("verdict") == "ok":
                out.append((key, e["source"], e))
        return out

    def summary(self, lane: str, sections: list[dict]) -> dict | None:
        """Section keys marked ok / bad for the lane, plus keys that no longer match a section."""
        entries = self.lanes.get(lane) or {}
        if not entries:
            return None
        known = {section_key(s) for s in sections}
        out = {"ok": [], "bad": [], "orphaned": []}
        for key, e in entries.items():
            v = e.get("verdict")
            if key != "*" and key not in known:
                out["orphaned"].append(key)
                continue
            if v == "ok":
                out["ok"].append(key)
            elif v == "bad":
                out["bad"].append(key)
        return {k: v for k, v in out.items() if v}


def splice(primary: dict, alternate: dict, start: float, end: float) -> dict:
    """The primary lane with the alternate's events/notes inside [start, end)."""
    kind = primary.get("kind")
    field = "events" if kind == "percussive" else "notes"
    keep = [x for x in (primary.get(field) or []) if not (start <= x[0] < end)]
    take = [x for x in (alternate.get(field) or []) if start <= x[0] < end]
    out = dict(primary)
    out[field] = sorted(keep + take, key=lambda x: x[0])
    return out


def apply_section_sources(parts: dict, alternates: dict, sections: list[dict], verdicts: Verdicts) -> dict:
    """Splice owner-chosen alternates into lanes per section. Returns {lane: [splice records]}."""
    applied: dict[str, list] = {}
    by_key = {section_key(s): s for s in sections}
    for lane in list(parts):
        for key, source, _e in verdicts.section_sources(lane):
            sec = by_key.get(key)
            alt = alternates.get(f"{lane}@{source}")
            if sec is None or alt is None:
                continue
            parts[lane] = splice(parts[lane], alt, sec["start"], sec["end"])
            parts[lane].setdefault("splices", []).append(
                {"section": key, "start": sec["start"], "end": sec["end"], "source": source})
            applied.setdefault(lane, []).append(key)
    return applied
