"""Bars from beats + downbeats, and the grid's self-checks. Everything else in the map is keyed to
these bars.

The beat tracker (Beat This!) is right most of the time and wrong in three ways that a drum tab of
One exposed (docs/PILOT-REPORT.md section 10), none of which the kit-lock refinement could see:
runs of doubled beats, a beat grid sitting a quarter or half a beat off the kick-and-snare pulse
for minutes at a time, and bars whose downbeat sits on the snare instead of the kick. Each has a
check here that uses only what the map already measures: `clean_beats` (intervals against the
local period), `correct_beat_phase` (where the kick and snare fall inside the beat) and
`vote_bar_phase` (what lands on each candidate downbeat: kicks, crashes, chord changes, section
starts). Every correction is recorded on the grid and on the bars it touched.
"""
from __future__ import annotations

from collections import Counter

import numpy as np


def _snap_downbeats(beats: np.ndarray, downbeats: np.ndarray, tol: float = 0.04) -> np.ndarray:
    """Beat This! downbeats are picked among beat positions; snap them so bar edges are beats."""
    if len(beats) == 0 or len(downbeats) == 0:
        return downbeats
    idx = np.searchsorted(beats, downbeats)
    snapped = []
    for d, i in zip(downbeats, idx):
        cands = [beats[j] for j in (i - 1, i) if 0 <= j < len(beats)]
        best = min(cands, key=lambda b: abs(b - d)) if cands else d
        snapped.append(best if abs(best - d) <= tol else d)
    return np.array(sorted(set(snapped)))


def _local_period(beats: np.ndarray, halfwin: int = 8) -> np.ndarray:
    """Per beat, the median interval in a +-halfwin window: a run of doubled beats does not move it."""
    if len(beats) < 2:
        return np.full(len(beats), 0.5)
    d = np.diff(beats)
    return np.array([np.median(d[max(0, k - halfwin):min(len(d), k + halfwin)]) for k in range(len(beats))])


def clean_beats(beats, conf=None, downbeat_prob=None, min_ratio: float = 0.6, fill: tuple = (1.5, 2.6)):
    """Drop a beat that falls within min_ratio of the local period after the previous kept beat
    (the tracker's doubled beats: on One it emitted 100 bpm verses with 150-200 bpm bars inside
    them), and fill a gap of fill[0]..fill[1] periods with evenly spaced beats (one or two missing
    beats; a longer gap is a break, left alone). conf and downbeat_prob follow the beats; an
    inserted beat gets its neighbours' mean confidence and a near-zero downbeat probability."""
    beats = np.asarray(beats, dtype=float)
    n = len(beats)
    conf = None if conf is None else np.asarray(conf, dtype=float)
    dbp = None if downbeat_prob is None else np.asarray(downbeat_prob, dtype=float)
    if n < 8:
        return beats, conf, dbp, {"applied": False, "reason": "fewer than 8 beats"}
    li = _local_period(beats)
    keep = [0]
    for k in range(1, n):
        if beats[k] - beats[keep[-1]] < min_ratio * li[k]:
            continue
        keep.append(k)
    dropped_idx = sorted(set(range(n)) - set(keep))
    dropped = [float(beats[k]) for k in dropped_idx]
    kept = beats[keep]
    kconf = conf[keep] if conf is not None else None
    kdbp = dbp[keep] if dbp is not None else None
    # a kept beat next to a dropped one is suspect (the tracker was off the pulse there too):
    # re-space each suspect stretch evenly between its good neighbours at the local period
    respaced = 0
    if dropped_idx:
        suspect = np.zeros(len(keep), dtype=bool)
        keep_arr = np.array(keep)
        for k in dropped_idx:
            before = np.searchsorted(keep_arr, k) - 1
            for j in (before, before + 1):
                if 0 <= j < len(keep):
                    suspect[j] = True
        lk0 = _local_period(kept)
        j = 0
        while j < len(kept):
            if not suspect[j]:
                j += 1
                continue
            a = j - 1
            b = j
            while b < len(kept) and suspect[b]:
                b += 1
            if a >= 0 and b < len(kept):
                span = kept[b] - kept[a]
                m = int(round(span / lk0[a])) - 1
                if m >= 1 and b - a - 1 >= 1:
                    new = kept[a] + span * np.arange(1, m + 1) / (m + 1)
                    kept = np.concatenate([kept[:a + 1], new, kept[b:]])
                    if kconf is not None:
                        cfill = 0.8 * (kconf[a] + kconf[b]) / 2
                        kconf = np.concatenate([kconf[:a + 1], np.full(m, cfill), kconf[b:]])
                    if kdbp is not None:
                        kdbp = np.concatenate([kdbp[:a + 1], np.full(m, 0.01), kdbp[b:]])
                    suspect = np.concatenate([suspect[:a + 1], np.zeros(m, dtype=bool), suspect[b:]])
                    lk0 = _local_period(kept)
                    respaced += m
                    j = a + 1 + m
                    continue
            j = b
    out_b, out_c, out_p, inserted = [], [], [], []
    lk = _local_period(kept)
    for j in range(len(kept)):
        out_b.append(kept[j])
        out_c.append(kconf[j] if kconf is not None else 1.0)
        out_p.append(kdbp[j] if kdbp is not None else 0.0)
        if j + 1 < len(kept):
            gap = kept[j + 1] - kept[j]
            if fill[0] * lk[j] <= gap <= fill[1] * lk[j]:
                m = int(round(gap / lk[j])) - 1
                for q in range(1, m + 1):
                    t = kept[j] + gap * q / (m + 1)
                    out_b.append(t)
                    out_c.append(0.8 * (((kconf[j] + kconf[j + 1]) / 2) if kconf is not None else 1.0))
                    out_p.append(0.01)
                    inserted.append(float(t))
    rec = {"applied": True, "dropped": len(dropped), "inserted": len(inserted), "respaced": respaced,
           "dropped_times": [round(t, 3) for t in dropped], "inserted_times": [round(t, 3) for t in inserted],
           "method": f"drop a beat closer than {min_ratio} local periods to its predecessor; fill gaps of {fill[0]}-{fill[1]} periods"}
    return (np.array(out_b), np.array(out_c) if conf is not None else None,
            np.array(out_p) if dbp is not None else None, rec)


METER_PRIOR = {4: 0.0, 3: 1.0, 2: 1.5}  # nats per bar: a mild preference for 4 over 3 over 2


def smooth_downbeats(beats, downbeat_prob, meters=(2, 3, 4), switch_penalty: float = 6.0,
                     meter_prior: dict | None = None, preferred_len=None, pref_penalty: float = 3.0) -> tuple[np.ndarray, list[int]]:
    """Meter-consistent downbeat decoding (the job madmom's DBN does after Beat This!).

    States are (bar length m, position k in the bar). Each beat emits log p if it is a downbeat
    candidate (k == 0) and log(1 - p) otherwise. A bar must complete before the length may change,
    and changing length costs `switch_penalty` nats, so isolated 1- and 2-beat "bars" the raw picker
    produces disappear unless the downbeat evidence insists. `meter_prior` charges each bar by its
    length (default: 4 free, 3 costs 1 nat, 2 costs 1.5), so a half-time passage where the model
    fires on beats 1 and 3 stays in 4 unless the evidence is strong and consistent. With
    `preferred_len` (per beat, 0 = no preference) a bar that starts at beat i with a length other
    than preferred_len[i] costs pref_penalty nats more: a second decode can then move beat 1
    without changing the meter the first decode found.
    Returns (downbeat times, bar lengths)."""
    prior = METER_PRIOR if meter_prior is None else meter_prior
    beats = np.asarray(beats, dtype=float)
    p = np.clip(np.asarray(downbeat_prob, dtype=float), 1e-3, 1 - 1e-3)
    n = len(beats)
    if n == 0:
        return np.zeros(0), []
    pref = np.zeros(n, dtype=int) if preferred_len is None else np.asarray(preferred_len, dtype=int)
    pref_cost = lambda i, m: pref_penalty if (pref[i] and pref[i] != m) else 0.0
    states = [(m, k) for m in meters for k in range(m)]
    S = len(states)
    idx = {st: i for i, st in enumerate(states)}
    NEG = -1e18
    score = np.full((n, S), NEG)
    back = np.zeros((n, S), dtype=int)
    emit = lambda i, k: np.log(p[i]) if k == 0 else np.log(1 - p[i])
    for si, (m, k) in enumerate(states):
        if k == 0:
            score[0, si] = emit(0, 0) - prior.get(m, 0.0) - pref_cost(0, m)
    for i in range(1, n):
        for si, (m, k) in enumerate(states):
            e = emit(i, k)
            if k > 0:
                prev = idx[(m, k - 1)]
                score[i, si] = score[i - 1, prev] + e
                back[i, si] = prev
            else:
                best, bprev = NEG, 0
                for m2 in meters:
                    prev = idx[(m2, m2 - 1)]
                    cand = score[i - 1, prev] + e - (0.0 if m2 == m else switch_penalty) - prior.get(m, 0.0) - pref_cost(i, m)
                    if cand > best:
                        best, bprev = cand, prev
                score[i, si] = best
                back[i, si] = bprev
    si = int(np.argmax(score[-1]))
    path = [si]
    for i in range(n - 1, 0, -1):
        si = back[i, si]
        path.append(si)
    path.reverse()
    downbeats = [beats[i] for i, si in enumerate(path) if states[si][1] == 0]
    lengths = [states[si][0] for si in path if states[si][1] == 0]
    return np.asarray(downbeats), lengths


def _no_grid_spans(beats: np.ndarray, beat_conf: np.ndarray, duration: float, med_ioi: float) -> list:
    """Before the first beat, gaps, low-confidence runs, after the last beat."""
    spans = []
    if len(beats) == 0:
        return [{"start": 0.0, "end": duration, "reason": "no beats detected"}]
    if beats[0] > 2.0:
        spans.append({"start": 0.0, "end": round(float(beats[0]), 3), "reason": "before first beat"})
    gap_thr = max(2.5 * med_ioi, 1.5)
    for a, b in zip(beats[:-1], beats[1:]):
        if b - a > gap_thr:
            spans.append({"start": round(float(a), 3), "end": round(float(b), 3), "reason": "beat gap"})
    low = beat_conf < 0.35
    i = 0
    while i < len(beats):
        if low[i]:
            j = i
            while j + 1 < len(beats) and low[j + 1]:
                j += 1
            if j - i + 1 >= 4:
                spans.append({"start": round(float(beats[i]), 3), "end": round(float(beats[j]), 3),
                              "reason": "low beat confidence"})
            i = j + 1
        else:
            i += 1
    if duration - (beats[-1] + med_ioi) > 2.0:
        spans.append({"start": round(float(beats[-1] + med_ioi), 3), "end": round(duration, 3),
                      "reason": "after last beat"})
    return spans


def _make_bars(beats: np.ndarray, downbeats: np.ndarray, duration: float, beat_conf: np.ndarray, spans: list) -> list:
    """One bar per downbeat (plus a pickup bar for beats before the first downbeat); the last bar
    ends one beat after the last beat. Sets i, n_beats, tempo_bpm, confidence, has_grid."""
    med_ioi = float(np.median(np.diff(beats))) if len(beats) > 1 else 0.5
    if len(downbeats) == 0 and len(beats) >= 4:
        downbeats = beats[::4]
    end_time = min(duration, float(beats[-1]) + med_ioi) if len(beats) else duration
    edges = [float(d) for d in downbeats if d < end_time] + [end_time]
    all_bars = []
    if len(beats) and len(downbeats) and beats[0] < downbeats[0] - 1e-3:
        pb = beats[beats < downbeats[0] - 1e-3]
        all_bars.append(dict(start=float(pb[0]), end=float(downbeats[0]), beats=[round(float(b), 4) for b in pb], pickup=True))
    for a, b in zip(edges[:-1], edges[1:]):
        bb = beats[(beats >= a - 1e-3) & (beats < b - 1e-3)]
        all_bars.append(dict(start=a, end=b, beats=[round(float(x), 4) for x in bb], pickup=False))
    conf_of = lambda ts: float(np.mean([beat_conf[int(np.argmin(np.abs(beats - t)))] for t in ts])) if len(ts) else 0.0

    def in_span(a, b):
        return any(min(b, s["end"]) - max(a, s["start"]) > 0.5 * (b - a) for s in spans)

    for i, bar in enumerate(all_bars):
        n = len(bar["beats"])
        dur = bar["end"] - bar["start"]
        bar["i"] = i
        bar["n_beats"] = n
        bar["tempo_bpm"] = round(60.0 * n / dur, 2) if n and dur > 0 else None
        bar["confidence"] = round(conf_of(bar["beats"]), 3)
        bar["start"] = round(bar["start"], 4)
        bar["end"] = round(bar["end"], 4)
        bar["has_grid"] = (n > 0) and bar["confidence"] >= 0.4 and not in_span(bar["start"], bar["end"])
    return all_bars


def _set_bars(grid: dict, beats: np.ndarray, downbeats: np.ndarray, beat_conf: np.ndarray, duration: float, carry: dict | None = None) -> None:
    """Rebuild bars and the grid's beat-level fields from a (beats, downbeats) pair; `carry` maps a
    time to extra per-bar fields to attach (keyed by the bar that contains it)."""
    med_ioi = float(np.median(np.diff(beats))) if len(beats) > 1 else 0.5
    spans = _no_grid_spans(beats, beat_conf, duration, med_ioi)
    bars = _make_bars(beats, downbeats, duration, beat_conf, spans)
    if carry:
        bar_of = bar_index_fn(bars)
        for t, fields in carry.items():
            i = bar_of(t + 1e-4)
            if i >= 0:
                bars[i].update(fields)
    valid = [b for b in bars if b["has_grid"] and not b["pickup"]]
    meter_counts: dict = {}
    for b in valid:
        meter_counts[b["n_beats"]] = meter_counts.get(b["n_beats"], 0) + 1
    tempos = [b["tempo_bpm"] for b in valid if b["tempo_bpm"]]
    grid.update({
        "beats": [round(float(b), 4) for b in beats],
        "downbeats": [round(float(d), 4) for d in downbeats],
        "beat_confidence": [round(float(c), 3) for c in beat_conf],
        "bars": bars,
        "no_grid_spans": spans,
        "meter_beats_per_bar": max(meter_counts, key=meter_counts.get) if meter_counts else None,
        "meter_histogram": {str(k): v for k, v in sorted(meter_counts.items())},
        "tempo_global_bpm": round(float(np.median(tempos)), 2) if tempos else None,
        "median_beat_s": round(med_ioi, 4),
    })


def build_grid(beats, downbeats, duration: float, beat_conf=None, downbeat_prob=None, smooth: bool = True,
               clean: bool = True) -> dict:
    """downbeat_prob: per-beat probability of being a downbeat (from the model's frame logits).
    When given and smooth=True, bars come from smooth_downbeats(); the model's raw downbeats are
    kept as downbeats_raw. With clean=True the beat list goes through clean_beats() first (the
    original list is kept as beats_raw)."""
    beats = np.asarray(sorted(beats), dtype=float)
    beat_conf = np.asarray(beat_conf if beat_conf is not None else np.ones(len(beats)), dtype=float)
    dbp = np.asarray(downbeat_prob, dtype=float) if downbeat_prob is not None and len(downbeat_prob) == len(beats) else None
    grid: dict = {}
    cleanup = {"applied": False, "reason": "disabled"}
    beats_raw = beats.copy()
    if clean and len(beats) >= 8:
        beats, beat_conf, dbp, cleanup = clean_beats(beats, beat_conf, dbp)
    grid["beats_raw"] = [round(float(b), 4) for b in beats_raw]
    grid["beat_cleanup"] = cleanup
    downbeats_raw = _snap_downbeats(beats, np.asarray(sorted(downbeats), dtype=float))
    downbeats = downbeats_raw
    smoothing = None
    if smooth and dbp is not None and len(beats) > 2:
        downbeats, lengths = smooth_downbeats(beats, dbp)
        smoothing = {"method": "viterbi over bar lengths 2/3/4, switch penalty 6 nats, meter prior 4:0 3:1 2:1.5 nats/bar",
                     "bar_length_histogram": {str(k): v for k, v in sorted(Counter(lengths).items())},
                     "raw_downbeats_kept": int(sum(1 for d in downbeats_raw if np.min(np.abs(downbeats - d)) < 0.03)),
                     "raw_downbeats_total": int(len(downbeats_raw))}
    grid["downbeats_raw"] = [round(float(d), 4) for d in downbeats_raw]
    grid["downbeat_smoothing"] = smoothing
    grid["downbeat_probability"] = [round(float(x), 3) for x in dbp] if dbp is not None else None
    _set_bars(grid, beats, np.asarray(downbeats, dtype=float), beat_conf, duration)
    return grid


def beat_position_fn(beats):
    """Return f(t) -> fractional beat index (beat 0 at beats[0]); linear between beats,
    extrapolated at the median interval beyond the ends."""
    beats = np.asarray(beats, dtype=float)
    if len(beats) < 2:
        return lambda t: np.asarray(t, dtype=float) / 0.5
    med = float(np.median(np.diff(beats)))
    idx = np.arange(len(beats), dtype=float)

    def f(t):
        t = np.asarray(t, dtype=float)
        out = np.interp(t, beats, idx)
        lo = t < beats[0]
        hi = t > beats[-1]
        out = np.where(lo, (t - beats[0]) / med, out)
        out = np.where(hi, idx[-1] + (t - beats[-1]) / med, out)
        return out
    return f


def bar_index_fn(bars):
    starts = np.array([b["start"] for b in bars])
    ends = np.array([b["end"] for b in bars])

    def f(t):
        i = int(np.searchsorted(starts, t, side="right") - 1)
        if i < 0 or t >= ends[i] + 1e-6:
            return -1
        return i
    return f


def _mode_filter(values: np.ndarray, halfwin: int = 2) -> np.ndarray:
    out = values.copy()
    n = len(values)
    for i in range(n):
        win = values[max(0, i - halfwin):i + halfwin + 1]
        c = Counter(win.tolist()).most_common()
        top = [v for v, k in c if k == c[0][1]]
        out[i] = values[i] if values[i] in top else top[0]
    return out


def _spans_of(bars: list, key: str) -> list:
    """Merge consecutive bars with the same non-zero value of `key` into (start, end, value)."""
    spans, cur = [], None
    for b in bars:
        v = b.get(key, 0)
        if v and cur and cur[2] == v and abs(cur[1] - b["start"]) < 1e-3:
            cur[1] = b["end"]
        elif v:
            if cur:
                spans.append(tuple(cur))
            cur = [b["start"], b["end"], v]
        else:
            if cur:
                spans.append(tuple(cur))
            cur = None
    if cur:
        spans.append(tuple(cur))
    return [(round(a, 2), round(b, 2), v) for a, b, v in spans]


def correct_beat_phase(grid: dict, duration: float, kick_times, snare_times, window_bars: int = 2,
                       min_weight: float = 4.0, min_concentration: float = 0.3, min_offset: float = 0.2,
                       weights: tuple = (0.0, 1.0)) -> dict:
    """Where the backbeat sits well inside the beat (a fifth of a beat or more off the grid) for a
    stretch of bars, move the grid onto it.

    For every bar, the snare onsets in a +-window_bars window are placed inside their beat as a
    phase 0..1 of the current grid, and their circular mean and concentration are taken. The snare
    alone: its backbeat is on a beat in nearly all popular music, while syncopated kicks sit on
    the quarter phases by design and, on One, spread the phase so wide that nothing qualified (the
    kick weight is a parameter, default 0). A bar qualifies when the window holds min_weight
    snare hits, the phases are concentrated (mean resultant length >= min_concentration) and the
    mean phase is at least min_offset of a beat from 0. Qualifying bars are mode-filtered over
    five; their beats move by the median phase of the neighbourhood, towards the nearer side; the
    list is cleaned where regions meet, downbeats snap to the moved beats and the bars are
    rebuilt. Small offsets are left to the kit lock, which cannot see large ones: a half-beat
    shift is on the 8th grid it measures against.
    """
    beats = np.asarray(grid["beats"], dtype=float)
    conf = np.asarray(grid["beat_confidence"], dtype=float)
    bars = grid["bars"]
    wk, ws = weights
    times = np.array(sorted([(t, wk) for t in kick_times if wk > 0] + [(t, ws) for t in snare_times]))
    rec = {"applied": False, "method": f"weighted circular mean phase of snare ({ws}) and kick ({wk}) onsets inside the beat over +-{window_bars} bars; "
                                        f"act when concentration >= {min_concentration} and |phase| >= {min_offset} beat; mode-filtered over 5 bars"}
    if len(beats) < 8 or not bars or len(times) < 20:
        rec["reason"] = "not enough beats or kit onsets"
        grid["beat_phase_correction"] = rec
        return grid
    t, w = times[:, 0], times[:, 1]
    frac = beat_position_fn(beats)(t)
    frac = frac - np.floor(frac)
    ang = 2 * np.pi * frac
    bar_of = bar_index_fn(bars)
    kit_bar = np.array([bar_of(x) for x in t])
    n = len(bars)
    phase = np.zeros(n)
    conc = np.zeros(n)
    flag = np.zeros(n, dtype=int)
    for i in range(n):
        sel = (kit_bar >= i - window_bars) & (kit_bar <= i + window_bars) & (kit_bar >= 0)
        wsum = w[sel].sum()
        if wsum < min_weight or not bars[i]["has_grid"]:
            continue
        z = (w[sel] * np.exp(1j * ang[sel])).sum() / wsum
        phi = (np.angle(z) / (2 * np.pi)) % 1.0
        phase[i], conc[i] = phi, abs(z)
        if abs(z) >= min_concentration and min(phi, 1 - phi) >= min_offset:
            flag[i] = 1
    filt = _mode_filter(flag)
    rec["per_bar"] = [[round(float(bars[i]["start"]), 2), round(float(phase[i]), 3), round(float(conc[i]), 2), int(flag[i]), int(filt[i])]
                      for i in range(n) if conc[i] > 0]
    if not np.any(filt):
        rec.update({"bars_shifted": 0, "bars_total": n})
        grid["beat_phase_correction"] = rec
        return grid
    # the shift of a flagged bar: the circular mean phase of the flagged bars around it (a plain
    # median flips sign around a half-beat offset), taken on the nearer side
    bar_shift = np.zeros(n)
    for i in range(n):
        if filt[i]:
            neigh = [phase[j] for j in range(max(0, i - 2), min(n, i + 3)) if flag[j]] or [phase[i]]
            z = np.mean(np.exp(2j * np.pi * np.array(neigh)))
            phi = (np.angle(z) / (2 * np.pi)) % 1.0
            bar_shift[i] = float(phi - 1.0 if phi > 0.5 else phi)
    li = _local_period(beats)
    beat_bar = np.array([bar_of(x + 1e-4) for x in beats])
    shift = np.zeros(len(beats))
    for k in range(len(beats)):
        i = beat_bar[k]
        if 0 <= i < n and filt[i]:
            shift[k] = bar_shift[i] * li[k]
    new_beats = beats + shift
    order = np.argsort(new_beats)
    new_beats, new_conf = new_beats[order], conf[order]
    new_beats, new_conf, _, seam = clean_beats(new_beats, new_conf, None)
    old_db = np.asarray(grid["downbeats"], dtype=float)
    moved_db = [d + shift[int(np.argmin(np.abs(beats - d)))] for d in old_db]
    new_db = np.array(sorted({float(new_beats[int(np.argmin(np.abs(new_beats - d)))]) for d in moved_db}))
    carry = {float(b["start"] + shift[int(np.argmin(np.abs(beats - b["start"])))]):
             {"beat_phase_corr": round(float(bar_shift[b["i"]]), 3), "beat_phase_concentration": round(float(conc[b["i"]]), 2)}
             for b in bars if filt[b["i"]]}
    old_dbp = grid.get("downbeat_probability")
    _set_bars(grid, new_beats, new_db, new_conf, duration, carry)
    if old_dbp is not None:
        odb = np.asarray(old_dbp, dtype=float)
        grid["downbeat_probability"] = [round(float(odb[int(np.argmin(np.abs(beats - x)))]), 3) for x in new_beats]
    applied = bar_shift[filt == 1]
    rec.update({"applied": True, "bars_shifted": int(np.count_nonzero(filt)), "bars_total": n,
                "median_shift_beats": round(float(np.median(np.abs(applied))), 3), "max_shift_beats": round(float(np.max(np.abs(applied))), 3),
                "spans": _spans_of(grid["bars"], "beat_phase_corr"),
                "seam_cleanup": {"dropped": seam.get("dropped", 0), "inserted": seam.get("inserted", 0)}})
    grid["beat_phase_correction"] = rec
    return grid


def _near(sorted_times: np.ndarray, t: float, tol: float) -> bool:
    if len(sorted_times) == 0:
        return False
    j = np.searchsorted(sorted_times, t)
    for k in (j - 1, j):
        if 0 <= k < len(sorted_times) and abs(sorted_times[k] - t) <= tol:
            return True
    return False


def vote_bar_phase(grid: dict, duration: float, kick_times, snare_times, crash_times, change_times, section_starts,
                   weights: dict | None = None, tracker_weight: float = 0.1, evidence_weight: float = 3.0,
                   evidence_zero: float = 0.8, pref_penalty: float = 3.0) -> dict:
    """Choose where beat 1 is, by what lands there, keeping the meter the first decode found.

    Per beat, the evidence that it is a downbeat: a kick (+1), a crash (+0.6; a crash within 40 ms
    of a snare is the snare bleeding into the crash stem and is dropped), a chord change (+0.5), a
    section start (+1.5, within 0.6 beat), a snare (-0.5: the backbeat is rarely beat 1). In
    log-odds that evidence, centred on evidence_zero and scaled by evidence_weight, is added to the
    tracker's own downbeat probability scaled down by tracker_weight (Beat This! is confidently
    wrong on One's 3/4 verses, putting beat 1 on the snare), and the meter Viterbi decodes the
    downbeats again with each beat preferring the bar length the first decode gave it (pref_penalty
    nats otherwise). So the phase flips where a whole passage of evidence says so, the meter stays,
    and the one odd bar a phase change needs lands where it costs least. Bars whose start was not a
    downbeat before are marked downbeat_moved.
    """
    W = {"kick": 1.0, "crash": 0.6, "change": 0.5, "section": 1.5, "snare": -0.5}
    if weights:
        W.update(weights)
    beats = np.asarray(grid["beats"], dtype=float)
    conf = np.asarray(grid["beat_confidence"], dtype=float)
    bars = grid["bars"]
    rec = {"applied": False, "weights": W, "tracker_weight": tracker_weight, "evidence_weight": evidence_weight,
           "method": "downbeats re-decoded by the meter Viterbi from sigmoid(tracker_weight * logit(p_tracker) + evidence_weight * (evidence - evidence_zero)), "
                     f"each beat preferring the first decode's bar length ({pref_penalty} nats otherwise)"}
    kick = np.array(sorted(kick_times), dtype=float)
    snare = np.array(sorted(snare_times), dtype=float)
    crash = np.array(sorted(crash_times), dtype=float)
    change = np.array(sorted(change_times), dtype=float)
    secs = np.array(sorted(section_starts), dtype=float)
    if len(beats) < 8 or len(bars) < 4 or len(kick) + len(crash) < 20:
        rec["reason"] = "not enough beats, bars or evidence"
        grid["bar_phase_vote"] = rec
        return grid
    if len(crash) and len(snare):
        j = np.clip(np.searchsorted(snare, crash), 1, len(snare) - 1)
        crash = crash[np.minimum(np.abs(crash - snare[j - 1]), np.abs(crash - snare[j])) > 0.04]
    li = _local_period(beats)
    ev = np.zeros(len(beats))
    for k, t in enumerate(beats):
        tol = max(0.04, 0.12 * li[k])
        ev[k] = (W["kick"] * _near(kick, t, tol) + W["crash"] * _near(crash, t, tol)
                 + W["change"] * _near(change, t, 0.3 * li[k]) + W["section"] * _near(secs, t, 0.6 * li[k])
                 + W["snare"] * _near(snare, t, tol))
    dbp = grid.get("downbeat_probability")
    logit = np.zeros(len(beats))
    if dbp is not None and len(dbp) == len(beats):
        pt = np.clip(np.asarray(dbp, dtype=float), 1e-3, 1 - 1e-3)
        logit = tracker_weight * np.log(pt / (1 - pt))
    p = 1.0 / (1.0 + np.exp(-(logit + evidence_weight * (ev - evidence_zero))))
    bar_of = bar_index_fn(bars)
    pref = np.zeros(len(beats), dtype=int)
    for k, t in enumerate(beats):
        i = bar_of(t + 1e-4)
        if i >= 0 and not bars[i]["pickup"] and bars[i]["n_beats"] in (2, 3, 4):
            pref[k] = bars[i]["n_beats"]
    old_db = np.asarray(grid["downbeats"], dtype=float)
    old_hist = dict(grid.get("meter_histogram", {}))
    new_db, lengths = smooth_downbeats(beats, p, preferred_len=pref, pref_penalty=pref_penalty)
    moved = [float(d) for d in new_db if len(old_db) == 0 or np.min(np.abs(old_db - d)) > 0.03]
    carry = {d: {"downbeat_moved": True} for d in moved}
    _set_bars(grid, beats, np.asarray(new_db, dtype=float), conf, duration, carry)
    rec.update({"applied": True, "bars_total": len(grid["bars"]), "downbeats_moved": len(moved),
                "bar_lengths_before": old_hist, "bar_lengths_after": {str(k): v for k, v in sorted(Counter(lengths).items())},
                "spans": [(a, b, True) for a, b, _v in _spans_of(grid["bars"], "downbeat_moved")],
                "evidence_counts": {"kick": int(len(kick)), "snare": int(len(snare)), "crash": int(len(crash)),
                                    "chord_changes": int(len(change)), "section_starts": int(len(secs))}})
    grid["bar_phase_vote"] = rec
    return grid


def refine_grid_phase(grid: dict, kit_times, window_bars: int = 4, min_onsets: int = 8,
                      max_shift_beats: float = 0.2, min_kit_hits: int = 2) -> dict:
    """Lock the beat grid onto the kit's own timing.

    Beat This! places beats within ~20 ms of the kit on clean material but ran 40-85 ms off the
    kit on One. For every bar, take the kit onsets (kick, snare, hats) in a +-window_bars window,
    measure each one's signed offset to the nearest 8th-note position of the current grid, and
    take the median. That offset, median-filtered across bars and clamped to +-max_shift_beats,
    shifts the bar's beats and bar lines. Bars whose window holds fewer than min_onsets kit hits,
    and bars where the kit itself is not playing (< min_kit_hits in the bar), keep Beat This!'s
    placement. The unrefined beats are kept as beats_unrefined; per-bar shifts are recorded.
    Runs after correct_beat_phase and vote_bar_phase, which handle the offsets this cannot see.
    """
    beats = np.asarray(grid["beats"], dtype=float)
    bars = grid["bars"]
    if len(beats) < 4 or not bars or len(kit_times) < min_onsets:
        grid["phase_refinement"] = {"applied": False, "reason": "not enough beats or kit onsets"}
        return grid
    kit = np.asarray(sorted(kit_times), dtype=float)
    pos = beat_position_fn(beats)(kit)
    off_8th = (pos * 2 - np.round(pos * 2)) / 2          # signed offset to the nearest 8th, in beats
    bar_of = bar_index_fn(bars)
    kit_bar = np.array([bar_of(t) for t in kit])
    n = len(bars)
    hits_in_bar = np.array([int(np.sum(kit_bar == i)) for i in range(n)])
    raw_shift = np.zeros(n)
    have = np.zeros(n, dtype=bool)
    for i in range(n):
        sel = (kit_bar >= i - window_bars) & (kit_bar <= i + window_bars)
        if sel.sum() >= min_onsets and hits_in_bar[i] >= min_kit_hits and bars[i]["has_grid"]:
            raw_shift[i] = float(np.median(off_8th[sel]))
            have[i] = True
    # median filter (3) over bars that have an estimate, then clamp
    shift = raw_shift.copy()
    for i in range(n):
        if have[i]:
            neigh = [raw_shift[j] for j in (i - 1, i, i + 1) if 0 <= j < n and have[j]]
            shift[i] = float(np.median(neigh))
    shift = np.clip(shift, -max_shift_beats, max_shift_beats)
    shift[~have] = 0.0

    # apply: each beat moves by the shift of its bar, scaled by that bar's beat length
    new_beats = beats.copy()
    bar_beat_len = np.array([(b["end"] - b["start"]) / max(b["n_beats"], 1) for b in bars])
    beat_bar = np.array([bar_of(t + 1e-4) for t in beats])
    for k, t in enumerate(beats):
        i = beat_bar[k]
        if 0 <= i < n and have[i]:
            new_beats[k] = t + shift[i] * bar_beat_len[i]
    # keep order (a large adjacent shift difference could cross beats; clamp makes this rare)
    new_beats = np.maximum.accumulate(new_beats)
    delta = new_beats - beats
    beat_shift_at = lambda t: float(delta[int(np.argmin(np.abs(beats - t)))]) if len(beats) else 0.0

    grid["beats_unrefined"] = [round(float(b), 4) for b in beats]
    grid["beats"] = [round(float(b), 4) for b in new_beats]
    grid["downbeats"] = [round(float(d + beat_shift_at(d)), 4) for d in grid["downbeats"]]
    for b in bars:
        d0 = beat_shift_at(b["start"])
        d1 = beat_shift_at(b["end"]) if b["end"] <= beats[-1] + 1e-3 else d0
        b["start"] = round(b["start"] + d0, 4)
        b["end"] = round(b["end"] + d1, 4)
        b["beats"] = [round(float(x + beat_shift_at(x)), 4) for x in b["beats"]]
        b["phase_shift_ms"] = round(float(shift[b["i"]] * bar_beat_len[b["i"]] * 1000.0), 1) if have[b["i"]] else None
    applied_ms = [b["phase_shift_ms"] for b in bars if b["phase_shift_ms"] is not None]
    grid["phase_refinement"] = {
        "applied": True,
        "method": f"median kit-onset offset to the 8th grid over +-{window_bars} bars, median-filtered, clamped +-{max_shift_beats} beat; bars with < {min_kit_hits} kit hits unshifted",
        "bars_shifted": int(have.sum()), "bars_total": n,
        "median_abs_shift_ms": round(float(np.median(np.abs(applied_ms))), 1) if applied_ms else 0.0,
        "max_abs_shift_ms": round(float(np.max(np.abs(applied_ms))), 1) if applied_ms else 0.0,
        "kit_onsets_used": int(len(kit)),
    }
    return grid
