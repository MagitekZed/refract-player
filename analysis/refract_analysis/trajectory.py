"""Per-bar trajectory: per part density / subdivision / level / register; rolled-up loudness."""
from __future__ import annotations

import numpy as np

from .grid import beat_position_fn, bar_index_fn

GRID_RANK = {"quarter": 1, "8th": 2, "8th-triplet": 2.5, "16th": 3, "16th-triplet": 3.5, "free": 4, "sparse": 0, "none": 0}


BINARY = [("quarter", 1.0), ("8th", 0.5), ("16th", 0.25)]
TRIPLET = [("8th-triplet", 1.0 / 3.0), ("16th-triplet", 1.0 / 6.0)]


def _fit(pos: np.ndarray, g: float, tol: float) -> float:
    err = np.abs(pos / g - np.round(pos / g)) * g
    return float(np.mean(err <= tol))


def subdivision(positions_beats: np.ndarray, tol: float = 0.12) -> tuple[str, float]:
    """Coarsest grid (in beats) that explains >= 80% of onset positions within `tol` beats.
    Binary grids are preferred; a triplet grid is reported only when it fits clearly better than
    any binary grid (a 16th pattern with missed hits otherwise passes as triplets). Fewer than
    three onsets is 'sparse': no grid can be read from one or two hits."""
    n = len(positions_beats)
    if n == 0:
        return "none", 0.0
    if n == 1:
        return "sparse", 1.0
    fits = {name: _fit(positions_beats, g, tol) for name, g in BINARY + TRIPLET}
    if n == 2:
        # two hits can only tell quarter (both on beats, e.g. a backbeat) from 8th; anything finer is unknowable
        for name in ("quarter", "8th"):
            if fits[name] >= 1.0:
                return name, 1.0
        return "sparse", 1.0
    for name, _ in BINARY:
        if fits[name] >= 0.8:
            return name, round(fits[name], 3)
    best_tri = max(TRIPLET, key=lambda t: fits[t[0]])[0]
    if fits[best_tri] >= 0.85 and fits[best_tri] >= fits["16th"] + 0.15:
        return best_tri, round(fits[best_tri], 3)
    if fits["16th"] >= 0.6:
        return "16th", round(fits["16th"], 3)
    return "free", round(max(fits.values()), 3)


def cluster_onsets(times: np.ndarray, gap_s: float = 0.03) -> np.ndarray:
    """Collapse onsets closer than gap_s into one (a strummed chord or a polyphonic note model's
    several notes per attack count as one rhythmic event)."""
    if len(times) == 0:
        return times
    t = np.sort(np.asarray(times, dtype=float))
    keep = [t[0]]
    for x in t[1:]:
        if x - keep[-1] >= gap_s:
            keep.append(x)
    return np.asarray(keep)


def _bar_slices(times: np.ndarray, bars) -> list[np.ndarray]:
    out = []
    for b in bars:
        out.append(times[(times >= b["start"]) & (times < b["end"])])
    return out


def _env_stats(env: list[float] | None, hop_s: float, start: float, end: float):
    if not env:
        return None, None
    i0, i1 = int(start / hop_s), max(int(start / hop_s) + 1, int(end / hop_s))
    seg = np.asarray(env[i0:i1], dtype=float)
    if len(seg) == 0:
        return None, None
    # mean of power, not of dB
    mean_db = 10 * np.log10(np.mean(10 ** (seg / 10)) + 1e-12)
    return round(float(mean_db), 1), round(float(seg.max()), 1)


def compute_trajectory(grid: dict, parts: dict, envelopes: dict | None, env_hop: float,
                       momentary_lufs: list[float] | None, lufs_hop: float, bar_novelty: list[float] | None,
                       novelty_bar_starts: list[float] | None) -> list[dict]:
    bars = grid["bars"]
    bpos = beat_position_fn(grid["beats"])
    out = []
    novelty_map = {}
    if bar_novelty and novelty_bar_starts:
        novelty_map = {round(s, 3): v for s, v in zip(novelty_bar_starts, bar_novelty)}

    per_part_slices = {}
    per_part_pitch = {}
    for name, part in parts.items():
        if part.get("kind") == "pitched":
            notes = np.asarray([n[:3] for n in (part.get("notes") or [])], dtype=float).reshape(-1, 3)
            times = cluster_onsets(notes[:, 0]) if len(notes) else np.zeros(0)
            per_part_pitch[name] = notes
        else:
            ev = np.asarray(part.get("events") or np.zeros((0, 2)), dtype=float)
            times = ev[:, 0] if len(ev) else np.zeros(0)
        per_part_slices[name] = (times, _bar_slices(times, bars))

    for bi, bar in enumerate(bars):
        n_beats = max(bar["n_beats"], 1)
        bar_dur = bar["end"] - bar["start"]
        entry = {"i": bi, "start": bar["start"], "end": bar["end"], "parts": {}}
        for name, (times, slices) in per_part_slices.items():
            ts = slices[bi]
            n = int(len(ts))
            pos = bpos(ts) - bpos(bar["start"]) if n else np.zeros(0)
            sub, fit = subdivision(pos)
            ioi = np.diff(np.sort(pos)) if n > 1 else np.zeros(0)
            level_mean, level_max = _env_stats((envelopes or {}).get(name), env_hop, bar["start"], bar["end"])
            p = {"n": n, "density": round(n / n_beats, 3), "rate_hz": round(n / bar_dur, 2) if bar_dur else 0,
                 "subdivision": sub, "subdivision_fit": fit,
                 "ioi_min_beats": round(float(np.percentile(ioi, 10)), 3) if len(ioi) else None,
                 "level_db": level_mean, "level_max_db": level_max}
            if name in per_part_pitch and n:
                notes = per_part_pitch[name]
                sel = notes[(notes[:, 0] >= bar["start"]) & (notes[:, 0] < bar["end"])]
                p["n_notes"] = int(len(sel))  # n above counts attacks (onsets within 30 ms merged)
                if len(sel):
                    p["register"] = round(float(sel[:, 2].mean()), 1)
                    p["pitch_lo"] = int(sel[:, 2].min())
                    p["pitch_hi"] = int(sel[:, 2].max())
            p["active"] = bool(n > 0) or (level_mean is not None and level_mean > -45.0)
            entry["parts"][name] = p
        if momentary_lufs:
            i0, i1 = int(bar["start"] / lufs_hop), max(int(bar["start"] / lufs_hop) + 1, int(bar["end"] / lufs_hop))
            seg = np.asarray(momentary_lufs[i0:i1], dtype=float)
            seg = seg[np.isfinite(seg)]
            if len(seg):
                entry["loudness_lufs"] = round(float(10 * np.log10(np.mean(10 ** (seg / 10)) + 1e-12)), 1)
                entry["loudness_max_lufs"] = round(float(seg.max()), 1)
        if envelopes and "mix" in envelopes:
            entry["mix_level_db"], _ = _env_stats(envelopes["mix"], env_hop, bar["start"], bar["end"])
        # a crude weight proxy: low-end level (kick + bass)
        lows = [entry["parts"][k]["level_db"] for k in ("kick", "bass") if k in entry["parts"] and entry["parts"][k]["level_db"] is not None]
        if lows:
            entry["low_weight_db"] = round(float(10 * np.log10(np.sum(10 ** (np.array(lows) / 10)) + 1e-12)), 1)
        nv = novelty_map.get(round(bar["start"], 3))
        if nv is not None:
            entry["novelty"] = nv
        drum_n = sum(entry["parts"][k]["n"] for k in ("kick", "snare", "hihat", "toms", "cymbals") if k in entry["parts"])
        entry["drum_events"] = drum_n
        entry["drum_density"] = round(drum_n / n_beats, 3)
        # the kit is "in" when the time-keeping pieces play at least twice in the bar
        entry["kit_active"] = sum(entry["parts"][k]["n"] for k in ("kick", "snare", "hihat") if k in entry["parts"]) >= 2
        out.append(entry)
    return out
