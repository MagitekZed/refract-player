"""Which source a kit lane trusts, decided from the sources themselves.

Three tracks with a reference (One and Amaranth against a drum tab, In Da Club by the owner's
ear; docs/PILOT-REPORT.md sections 10-12) showed the same thing: a source is most convincing to
the beat grid exactly when it is wrong, because bleed and over-triggering land on the grid too.
So the choice is made two other ways:

1. Plausibility. A piece has a ceiling in hits per beat averaged over the song (a hi-hat or
   shaker may fill every 16th, a cymbal lane at eight hits a beat is bleed, a tom lane averaging
   more than one hit a beat across a rap track is the kick). Sources over the ceiling are out.
2. Consensus. Each remaining source is scored by its mean agreement (F1 at +-50 ms) with the
   other remaining sources; the one the others agree with most wins. No tie-break on
   completeness or on grid timing: on One's hats the more complete source over-triggers, on In
   Da Club's shaker the more complete source is the better one, and the grid timing says the
   opposite of the owner's ear there; neither generalises, and the owner's verdict covers the
   case the data cannot.
3. Fallback. When no source agrees with the winner (consensus below LOW_AGREEMENT) or only one
   source is plausible, the pick follows FALLBACK_ORDER for the piece, the order the references
   so far support (MuScriptor for toms and cymbals: One 0.90 / 0.52, Amaranth 0.76 / 0.24 F1
   against the tab, where ADTOF's tom class found nothing on One), and the lane is tiered
   `prior`: a hint, not load-bearing. A lane whose pick has no hits is absent.

The owner's verdicts still override everything.
"""
from __future__ import annotations

import numpy as np

# hits per beat averaged over the song. These catch a stem that hears everything (In Da Club's
# cymbal stem at 8 a beat was the hi-hat), not playing styles: a blast beat is 4 snares a beat, a
# jazz ride two or three cymbal hits a beat, a shaker four, so the ceilings sit above all of those.
CEILING_PER_BEAT = {"kick": 4.5, "snare": 4.5, "hihat": 4.5, "toms": 1.0, "cymbals": 3.0}
AGREE_TOL_S = 0.05
LOW_AGREEMENT = 0.3
FALLBACK_ORDER = {
    "toms": ("muscriptor", "adtof_mix", "adtof_stem", "drumsep_onsets"),
    "cymbals": ("muscriptor", "adtof_stem", "adtof_mix", "drumsep_onsets"),
    "default": ("drumsep_onsets", "muscriptor", "adtof_mix", "adtof_stem"),
}


def _fallback(piece: str, names: list[str]) -> str:
    order = FALLBACK_ORDER.get(piece, FALLBACK_ORDER["default"])
    for pref in order:
        for n in names:
            if n == pref or n.startswith(pref + "-"):
                return n
    return names[0]


def pair_f1(a, b, tol: float = AGREE_TOL_S) -> float:
    """F1 of two onset lists under one-to-one greedy matching within tol seconds."""
    a = np.asarray(sorted(a), dtype=float)
    b = np.asarray(sorted(b), dtype=float)
    if len(a) == 0 or len(b) == 0:
        return 0.0
    used = np.zeros(len(b), dtype=bool)
    j = matched = 0
    for x in a:
        while j < len(b) and b[j] < x - tol:
            j += 1
        best, bd, jj = -1, tol + 1e-9, j
        while jj < len(b) and b[jj] <= x + tol:
            if not used[jj] and abs(b[jj] - x) < bd:
                best, bd = jj, abs(b[jj] - x)
            jj += 1
        if best >= 0:
            used[best] = True
            matched += 1
    p, r = matched / len(b), matched / len(a)
    return round(2 * p * r / (p + r), 3) if matched else 0.0


def choose_kit_source(cands: dict[str, list], beats, piece: str, grid_agreement=None, prefer: str | None = None) -> tuple[str, dict, dict]:
    """cands: source name -> [[t, vel], ...]. Returns (chosen, per-source scores, selection summary).
    `grid_agreement(times)` is recorded per source when given (information, not a criterion).
    With `prefer` (a source-name prefix, "muscriptor" in the medium profile) that source is the lane
    whenever it is plausible, by policy: the owner reviewed eight tracks and found MuScriptor the
    better kit transcriber on every lane but one, and consensus among three ADTOF-family sources was
    outvoting it (report section 13). The other sources then only measure agreement (the checker)."""
    n_beats = max(len(beats), 1)
    ceiling = CEILING_PER_BEAT.get(piece, 3.0)
    times = {k: [e[0] for e in v] for k, v in cands.items()}
    scores: dict[str, dict] = {}
    for k, ts in times.items():
        density = len(ts) / n_beats
        scores[k] = {"n": len(ts), "per_beat": round(density, 2), "plausible": 0 < density <= ceiling,
                     "agreement": grid_agreement(ts) if grid_agreement else None}
    plausible = [k for k in scores if scores[k]["plausible"]]
    summary = {"method": f"sources over {ceiling} hits/beat are out; the rest ranked by mean F1 at +-{int(AGREE_TOL_S * 1000)} ms with each other; "
                         f"below {LOW_AGREEMENT} the fallback order {FALLBACK_ORDER.get(piece, FALLBACK_ORDER['default'])} and the lane is a prior",
               "ceiling_per_beat": ceiling}
    preferred = next((k for k in plausible if prefer and (k == prefer or k.startswith(prefer + "-"))), None)
    if preferred:
        others = {j: pair_f1(times[preferred], times[j]) for j in plausible if j != preferred}
        for k in plausible:
            scores[k]["agrees_with"] = {j: pair_f1(times[k], times[j]) for j in plausible if j != k}
            scores[k]["consensus"] = round(float(np.mean(list(scores[k]["agrees_with"].values()))), 3) if len(plausible) > 1 else None
        conf = scores[preferred]["consensus"]
        reason = f"policy: {prefer} first; the other sources are the checker" + (f" (agreement {conf})" if conf is not None else "")
        scores[preferred]["reason"] = reason
        summary.update({"method": f"policy: a plausible {prefer} source is the lane; sources over {ceiling} hits/beat are out; the rest measure agreement",
                        "chosen": preferred, "confidence": conf, "tier": "measured", "plausible": plausible, "reason": reason, "absent": False})
        return preferred, scores, summary
    if len(plausible) >= 2:
        for k in plausible:
            others = {j: pair_f1(times[k], times[j]) for j in plausible if j != k}
            scores[k]["consensus"] = round(float(np.mean(list(others.values()))), 3)
            scores[k]["agrees_with"] = others
        chosen = max(plausible, key=lambda k: scores[k]["consensus"])
        conf = scores[chosen]["consensus"]
        if conf >= LOW_AGREEMENT:
            tier, reason = "measured", f"most agreed with by the other plausible sources ({conf})"
        else:
            chosen = _fallback(piece, plausible)
            conf = scores[chosen]["consensus"]
            tier, reason = "prior", f"no two plausible sources agree above {LOW_AGREEMENT}; fallback order for {piece}, the lane is a prior"
    elif len(plausible) == 1:
        chosen, conf, tier = plausible[0], None, "prior"
        reason = "the only plausible source; nothing to agree with it, so the lane is a prior"
    else:
        chosen = min(scores, key=lambda k: scores[k]["per_beat"]) if scores else ""
        conf, tier = None, "prior"
        reason = f"every source is over the ceiling ({ceiling}/beat) or empty; the least dense kept as a prior"
    if chosen:
        scores[chosen]["reason"] = reason
    summary.update({"chosen": chosen, "confidence": conf, "tier": tier, "plausible": plausible, "reason": reason,
                    "absent": bool(chosen) and scores[chosen]["n"] == 0})
    return chosen, scores, summary
