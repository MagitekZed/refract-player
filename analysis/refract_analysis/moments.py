"""Derived moments: entrances, dropouts, density steps, gear changes (subdivision steps), stops.
All derived from the per-bar trajectory; nothing here looks at audio.

Every moment carries a `confidence` in (0, 1]: how far past its threshold the evidence sits, so a
consumer can take the sure ones first. The list as thresholded is a prior (docs/PLAN.md); the
thresholds are tuned against the owner's verdict files, never against theory."""
from __future__ import annotations

from .trajectory import GRID_RANK

DENSITY_PARTS = ("kick", "snare", "hihat", "toms", "cymbals", "bass", "guitar", "piano", "other", "vocals")
GEAR_PARTS = ("kick", "hihat", "snare", "bass")
PERC = ("kick", "snare", "hihat", "toms", "cymbals")

# thresholds (the rules below read these; the confidence says how far past them a moment sits)
DENSITY_UP_RATIO = 1.8        # bar density vs the mean of the two bars before
DENSITY_UP_HOLD = 1.5         # the bar after must still be this far above
DENSITY_DOWN_RATIO = 0.55
DENSITY_DOWN_HOLD = 0.6
STOP_NEIGHBOUR_EVENTS = 4     # a stop bar's neighbours must each hold at least this many events


def _clamp(x: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return round(float(max(lo, min(hi, x))), 2)


def derive_moments(trajectory: list[dict], grid: dict) -> list[dict]:
    bars = grid["bars"]
    n = len(trajectory)
    if n == 0:
        return []
    parts = sorted({p for t in trajectory for p in t["parts"]})
    moments = []

    def active(i, p):
        if not (0 <= i < n) or p not in trajectory[i]["parts"]:
            return False
        pp = trajectory[i]["parts"][p]
        if p in PERC:
            return pp["n"] >= 2  # a single cymbal hit is not the part entering
        return pp["active"]

    def density(i, p):
        return trajectory[i]["parts"][p]["density"] if 0 <= i < n and p in trajectory[i]["parts"] else 0.0

    def sub_rank(i, p):
        if not (0 <= i < n) or p not in trajectory[i]["parts"]:
            return 0
        pp = trajectory[i]["parts"][p]
        if pp["n"] < 3:
            return 0
        return GRID_RANK.get(pp["subdivision"], 0)

    def sub_fit(i, p):
        return trajectory[i]["parts"][p].get("subdivision_fit", 0.0) if 0 <= i < n and p in trajectory[i]["parts"] else 0.0

    # entrances / dropouts: >= 2 bars of the opposite state on each side. Confidence: how solidly
    # the part plays on its active side (one event per beat over the two bars = 1.0).
    for p in parts:
        for i in range(n):
            if active(i, p) and not active(i - 1, p) and not active(i - 2, p) and active(i + 1, p) and (active(i + 2, p) or i + 2 >= n):
                if i >= 1:
                    after = 0.5 * (density(i, p) + density(i + 1, p))
                    moments.append({"type": "entrance", "part": p, "bar": i, "time": bars[i]["start"],
                                    "confidence": _clamp(after, 0.25, 1.0)})
            if not active(i, p) and active(i - 1, p) and active(i - 2, p) and not active(i + 1, p) and (not active(i + 2, p) or i + 2 >= n):
                before = 0.5 * (density(i - 1, p) + density(i - 2, p))
                moments.append({"type": "dropout", "part": p, "bar": i, "time": bars[i]["start"],
                                "confidence": _clamp(before, 0.25, 1.0)})

    # density steps: vs the mean of the previous two bars, sustained for the next bar. Confidence
    # 0.5 at the threshold, 1.0 at twice the step (up) or at a drop to silence (down).
    for p in DENSITY_PARTS:
        if p not in parts:
            continue
        for i in range(2, n - 1):
            prev = 0.5 * (density(i - 1, p) + density(i - 2, p))
            cur, nxt = density(i, p), density(i + 1, p)
            if prev >= 0.5 and cur >= DENSITY_UP_RATIO * prev and nxt >= DENSITY_UP_HOLD * prev:
                ratio = cur / prev
                moments.append({"type": "density_up", "part": p, "bar": i, "time": bars[i]["start"],
                                "detail": {"from": round(prev, 2), "to": round(cur, 2)},
                                "confidence": _clamp(0.5 + 0.5 * (ratio - DENSITY_UP_RATIO) / DENSITY_UP_RATIO, 0.5, 1.0)})
            elif prev >= 1.0 and cur > 0 and cur <= DENSITY_DOWN_RATIO * prev and nxt <= DENSITY_DOWN_HOLD * prev:
                ratio = cur / prev
                moments.append({"type": "density_down", "part": p, "bar": i, "time": bars[i]["start"],
                                "detail": {"from": round(prev, 2), "to": round(cur, 2)},
                                "confidence": _clamp(0.5 + 0.5 * (DENSITY_DOWN_RATIO - ratio) / DENSITY_DOWN_RATIO, 0.5, 1.0)})

    # gear changes: subdivision rank steps on kick / hats / snare / bass, held for 2 bars either side.
    # Confidence: the weaker of the two subdivision fits on either side of the step.
    for p in GEAR_PARTS:
        if p not in parts:
            continue
        for i in range(2, n - 1):
            r0, r1 = sub_rank(i - 1, p), sub_rank(i, p)
            if r0 == 0 or r1 == 0:
                continue
            if sub_rank(i - 2, p) == r0 and sub_rank(i + 1, p) == r1 and r1 != r0:
                kind = "gear_up" if r1 > r0 else "gear_down"
                moments.append({"type": kind, "part": p, "bar": i, "time": bars[i]["start"],
                                "detail": {"from": trajectory[i - 1]["parts"][p]["subdivision"],
                                           "to": trajectory[i]["parts"][p]["subdivision"]},
                                "confidence": _clamp(min(sub_fit(i - 1, p), sub_fit(i, p)), 0.3, 1.0)})

    # stops: a bar with no events in any part while neighbours have many. Confidence from how busy
    # the neighbours are (eight events each = 1.0).
    for i in range(2, n - 2):
        tot = sum(trajectory[i]["parts"][p]["n"] for p in parts)
        before = sum(trajectory[i - 1]["parts"][p]["n"] for p in parts)
        after = sum(trajectory[i + 1]["parts"][p]["n"] for p in parts)
        if tot == 0 and before >= STOP_NEIGHBOUR_EVENTS and after >= STOP_NEIGHBOUR_EVENTS:
            moments.append({"type": "stop", "part": None, "bar": i, "time": bars[i]["start"],
                            "confidence": _clamp(min(before, after) / (2 * STOP_NEIGHBOUR_EVENTS), 0.5, 1.0)})

    moments.sort(key=lambda m: (m["time"], m["type"], m["part"] or ""))
    return moments
