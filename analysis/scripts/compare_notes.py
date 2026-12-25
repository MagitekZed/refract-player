"""MuScriptor vs Basic Pitch per track: instruments, counts per mapped part, grid agreement of onsets,
and the MuScriptor drum hits against ADTOF. Run: uv run python scripts/compare_notes.py [slug ...]"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from refract_analysis.config import all_slugs, track_context  # noqa: E402
from refract_analysis.songmap import _part_from_instrument, GM_KIT, _muscriptor_lag_ms  # noqa: E402


def load(ctx, stage):
    p = ctx.stage_json(stage)
    if not p.exists():
        return None
    d = json.loads(p.read_text(encoding="utf-8"))
    return d.get("data") if d.get("status") == "ok" else None


def agreement(times, beats, tol_ms=30.0):
    beats = np.asarray(beats, dtype=float)
    if len(times) == 0 or len(beats) < 2:
        return float("nan")
    med = float(np.median(np.diff(beats)))
    tol = min(tol_ms / 1000, 0.08 * med)
    pos = np.interp(np.asarray(times, dtype=float), beats, np.arange(len(beats)), left=np.nan, right=np.nan)
    pos = pos[~np.isnan(pos)]
    err = np.abs(pos * 4 - np.round(pos * 4)) / 4 * med
    return float(np.mean(err <= tol))


def cluster(times, gap=0.03):
    t = np.sort(np.asarray(times, dtype=float))
    if len(t) == 0:
        return t
    keep = [t[0]]
    for x in t[1:]:
        if x - keep[-1] >= gap:
            keep.append(x)
    return np.asarray(keep)


def main():
    slugs = sys.argv[1:] or all_slugs()
    for slug in slugs:
        ctx = track_context(slug)
        bp, beats, ad = load(ctx, "notes_basicpitch"), load(ctx, "beats"), load(ctx, "drums_adtof")
        b = beats["beats"] if beats else []
        runs = [(stage, load(ctx, stage)) for stage in ("notes_muscriptor", "notes_muscriptor_medium", "notes_muscriptor_small")]
        runs = [(st, d) for st, d in runs if d]
        print(f"== {slug}")
        if not runs:
            print("   MuScriptor: no result")
            continue
        rec = {}
        for st, d in runs:
            meta = json.loads(ctx.stage_json(st).read_text(encoding="utf-8"))
            lag = _muscriptor_lag_ms(d["notes"], b)
            shift = -lag / 1000.0 if abs(lag) >= 15.0 else 0.0
            if shift:
                d = dict(d, notes={inst: [[on + shift, off + shift, p] for on, off, p in notes] for inst, notes in d["notes"].items()})
            rec[d["variant"]] = (d, meta.get("runtime_s"), lag, shift)
        for variant, (d, rt, lag, shift) in rec.items():
            print(f"   {variant:6s} {rt:7.0f} s  lag {lag:+5.1f} ms (shift applied {shift*1000:+.0f} ms)  instruments: "
                  + ", ".join(f"{k} {v}" for k, v in sorted(d["instruments"].items(), key=lambda kv: -kv[1])))

        def by_part(d):
            parts: dict[str, list] = {}
            drums: dict[str, list] = {}
            for inst, notes in d["notes"].items():
                part = _part_from_instrument(inst)
                if part == "drums":
                    for on, off, pitch in notes:
                        piece = GM_KIT.get(pitch)
                        if piece:
                            drums.setdefault(piece, []).append(on)
                    continue
                parts.setdefault(part, []).extend(notes)
            return parts, drums

        cols = list(rec) + ["basicpitch"]
        print("   part     " + "".join(f"{c:>26s}" for c in cols) + "      (notes/attacks  grid-agree  median pitch/dur)")
        for part in ("bass", "vocals", "guitar", "piano", "other"):
            cells = []
            for c in cols:
                notes = by_part(rec[c][0])[0].get(part, []) if c != "basicpitch" else (bp or {}).get("notes", {}).get(part, [])
                att = cluster([n[0] for n in notes])
                if notes:
                    cells.append(f"{len(notes):5d}/{len(att):5d} {agreement(att, b):4.2f} {np.median([n[2] for n in notes]):4.0f}/{np.median([n[1]-n[0] for n in notes])*1000:4.0f}ms")
                else:
                    cells.append(f"{'-':>26s}")
            print(f"   {part:8s} " + "".join(f"{x:>26s}" for x in cells))
        src = ad.get("on_drums_stem", ad.get("on_mix", {})) if ad else {}
        print("   drums    " + "".join(f"{c:>26s}" for c in list(rec)) + "                     ADTOF")
        for piece in ("kick", "snare", "hihat", "toms", "cymbals"):
            cells = []
            for c in rec:
                hits = by_part(rec[c][0])[1].get(piece, [])
                cells.append(f"{len(hits):5d} (agree {agreement(hits, b):4.2f})" if hits else f"{'-':>20s}")
            ah = [e[0] for e in src.get(piece, [])]
            print(f"   {piece:8s} " + "".join(f"{x:>26s}" for x in cells) + f"   {len(ah):5d} (agree {agreement(ah, b):4.2f})")


if __name__ == "__main__":
    main()
