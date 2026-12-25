"""Compare a song map's kit lanes, and every kit source in the cached stage records, against an
ASCII drum tab (the kind on Ultimate Guitar): per section and per piece, how many of the tab's hits
each source finds (recall), how many of its own hits the tab has (precision), and where the map's
beat grid disagrees with the tab's bars.

usage: python scripts/compare_tab.py <slug> <tab.txt> [--tolerance-ms 70] [--json <out>] [--verbose]

The tab has no clock, so it is aligned onto the audio. Bars are read column by column (a missing
bar line in one row does not shift the others); each bar's beat count and resolution come from its
width, the meter annotations and the hi-hat row. A Viterbi pass then places every bar on a 20 ms
time grid: a bar's length is its beat count times the local beat period (the median of the map's
beat intervals around that time, which survives the beat tracker's glitch runs) at 1x or 2x the
map's beat rate (the tracker doubles the tempo in fast sections); consecutive bars may slip by up
to 120 ms (tempo wobble), by a beat (a dropped or doubled beat) or, at a tab line break, by a bar
(a tab line that is a bar short or long), each at a cost. Each placement is scored by the onset
envelope of the DrumSep stem of each piece at the tab's hit times, so a shift that lands kicks on
hi-hats loses, and the map's own beat phases are never used, which is what lets the result audit
them. The tab file stays outside the repo (it is someone else's transcription); the scores are
what goes in the report.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from refract_analysis.config import MAPS_DIR, track_context  # noqa: E402
from refract_analysis.songmap import GM_KIT  # noqa: E402

PIECES = ("kick", "snare", "hihat", "toms", "cymbals")
STEM_FOR_PIECE = {"kick": ("kick",), "snare": ("snare",), "hihat": ("hh",), "toms": ("toms",), "cymbals": ("crash", "ride")}
WEIGHT = {"kick": 1.0, "snare": 1.0, "toms": 0.7, "cymbals": 0.6, "hihat": 0.3}   # how much a piece says about where the bar is
ROW_RE = re.compile(r"^([A-Za-z]{1,2}) ?\|(.*)$")
METER_RE = re.compile(r"\((\d)/(\d)[^)]*\)")
REPEAT_RE = re.compile(r"^\s*\|[-\s]*[Xx](\d)[-\s]*\|?\s*$")
SECTION_RE = re.compile(r"^\s*\[([^\]]+)\]")
FREE_SECTION_RE = re.compile(r"^\s*(Guitar Solo|Solo|Bridge|Outro|Intro|Verse|Chorus|Interlude)\b", re.I)
ALLOWED_CPB = (2, 3, 4, 6, 8)          # characters per beat: 8ths, triplet 8ths, 16ths, sextuplets, 32nds
ALLOWED_BEATS = (2, 3, 4, 5, 6, 7)
EIGHTH_GRID = {2: 2, 3: 3, 4: 2, 6: 3, 8: 4}   # chars between 8th notes (quarters for the 8th/triplet rows)
RATES = (1, 2)
DT = 0.02                                     # the alignment's time grid


# ---------------------------------------------------------------- tab parsing

def piece_of(label: str, ch: str) -> str | None:
    """Row label (and the character, for the hat row's crash accents) to a kit lane. The map's
    cymbals lane is crash + ride, so a ride row counts as cymbals too."""
    if label in ("B", "BD", "K"):
        return "kick"
    if label in ("S", "SD", "SN"):
        return "snare"
    if label in ("t", "T", "F", "FT", "LT", "MT", "HT", "T1", "T2"):
        return "toms"
    if label in ("C", "CC", "Cr", "CR", "R", "Rd", "RD", "Ch", "Sp"):
        return "cymbals"
    if label in ("H", "HH", "Hh"):
        return "cymbals" if ch == "X" else "hihat"
    return None


def grid_fit(positions: list[int], cpb: int) -> float:
    if not positions:
        return 0.5
    g = EIGHTH_GRID[cpb]
    return sum(1 for p in positions if p % g == 0) / len(positions)


def hat_regular(hat_pos: list[int], cpb: int) -> float:
    if len(hat_pos) < 2:
        return 0.5
    spacing = Counter(np.diff(sorted(hat_pos)).tolist()).most_common(1)[0][0]
    return 1.0 if float(spacing) in (cpb, cpb / 2, cpb / 4, 2 * cpb) else 0.0


def decide_meter(bar: dict, forced: int | None, state: dict):
    w = bar["width"]
    prev = state["prev"]
    hist = state["history"][-8:]
    main = Counter(hist).most_common(1)[0][0] if hist else 4
    if forced and w % forced == 0:
        return forced, w // forced, 9.0, True
    cands = []
    for cpb in ALLOWED_CPB:
        if w % cpb:
            continue
        beats = w // cpb
        if beats not in ALLOWED_BEATS:
            continue
        # keeping the meter outranks keeping the resolution: a 24-wide bar among 12-wide 3/4 bars is a
        # 3/4 bar written at double resolution for a fill, not a 6/4 bar
        score = 0.0
        if prev and (beats, cpb) == prev:
            score += 2.0
        if beats == main:
            score += 1.5
        if prev and beats == prev[0]:
            score += 1.0
        if prev and cpb == prev[1]:
            score += 0.5
        if cpb == 4:
            score += 0.25
        score += grid_fit(bar["positions"], cpb)
        score += hat_regular(bar["hat_pos"], cpb)
        cands.append((score, beats, cpb))
    if not cands:
        return (prev[0] if prev else main), None, 0.0, False
    cands.sort(reverse=True)
    margin = cands[0][0] - cands[1][0] if len(cands) > 1 else 9.0
    return cands[0][1], cands[0][2], margin, False


def parse_block(rows, pending, state, warnings, section, block_id):
    ref = max(rows, key=lambda r: r[1].count("|"))[1]
    bounds, c0 = [], 0
    for c, ch in enumerate(ref):
        if ch == "|":
            if c > c0:
                bounds.append((c0, c))
            c0 = c + 1
    if not bounds:
        return []
    bars = [{"width": b - a, "hits": {}, "positions": [], "hat_pos": [], "section": section, "block": block_id}
            for a, b in bounds]
    for label, content in rows:
        # a legend line ("H |-Hi-Hat---|") holds a word: three or more letters with at least two
        # distinct ones; a run of one letter ("OOOOOO", a kick burst or a snare roll) is hits
        if any(len(set(w.lower())) >= 2 for w in re.findall(r"[A-Za-z]{3,}", content)):
            warnings.append(f"block {block_id}: row {label} holds words (a legend line); skipped")
            continue
        for c, ch in enumerate(content):
            if ch in "-| ":
                continue
            k = next((i for i, (a, b) in enumerate(bounds) if a <= c < b), None)
            if k is None:
                warnings.append(f"block {block_id}: row {label} col {c} is past the last bar line; dropped")
                continue
            piece = piece_of(label, ch)
            if piece is None:
                warnings.append(f"block {block_id}: row '{label}' unknown; dropped")
                break
            a, b = bounds[k]
            bars[k]["hits"].setdefault(piece, []).append((c - a) / (b - a))
            bars[k]["positions"].append(c - a)
            if label == "H":
                bars[k]["hat_pos"].append(c - a)
    forced = {}
    for col, beats in pending["meters"]:
        cc = col - 2  # the row label and its bar line take two columns
        target = 0 if cc < 0 else next((i for i, (a, b) in enumerate(bounds) if a <= cc < b), len(bars) - 1)
        prev_cpb = state["prev"][1] if state["prev"] else None
        chosen = None
        for i in range(target, len(bars)):
            w = bars[i]["width"]
            if w % beats == 0 and (w // beats == prev_cpb or (prev_cpb is None and w // beats in ALLOWED_CPB)):
                chosen = i
                break
        if chosen is None:
            for i in range(target, len(bars)):
                w = bars[i]["width"]
                if w % beats == 0 and w // beats in ALLOWED_CPB:
                    chosen = i
                    break
        if chosen is None:
            warnings.append(f"block {block_id}: meter {beats}/4 fits no bar")
            continue
        forced[chosen] = beats
    for i, bar in enumerate(bars):
        bar["beats"], bar["cpb"], bar["margin"], bar["forced"] = decide_meter(bar, forced.get(i), state)
        if bar["cpb"]:
            state["prev"] = (bar["beats"], bar["cpb"])
        state["history"].append(bar["beats"])
    return bars


def parse_tab(text: str):
    bars, warnings = [], []
    pending = {"meters": [], "repeat": 1}
    state = {"prev": None, "history": []}
    block_rows: list = []
    section = None
    block_id = 0

    def flush():
        nonlocal block_rows, block_id
        if not block_rows:
            return
        new = parse_block(block_rows, pending, state, warnings, section, block_id)
        for rep in range(pending["repeat"]):
            for b in new:
                bb = dict(b)
                bb["repeat"] = rep
                bb["i"] = len(bars)
                bars.append(bb)
        block_id += 1
        pending["meters"], pending["repeat"] = [], 1
        block_rows = []

    for ln in text.splitlines():
        m = ROW_RE.match(ln)
        if m:
            block_rows.append((m.group(1), m.group(2)))
            continue
        flush()
        s = SECTION_RE.match(ln)
        if s:
            section = s.group(1).strip()
        elif FREE_SECTION_RE.match(ln) and "|" not in ln:
            section = ln.strip()
        r = REPEAT_RE.match(ln)
        if r:
            pending["repeat"] = int(r.group(1))
        for mm in METER_RE.finditer(ln):
            pending["meters"].append((mm.start(), int(mm.group(1))))
    flush()
    return bars, warnings


# ---------------------------------------------------------------- alignment

def onset_envelope(wav_path: Path, hop: int = 220):
    """Spectral-flux onset envelope at ~100 fps, normalised by a running 98th percentile (5 s
    blocks, max over the neighbouring blocks) so a quiet verse scores like a loud chorus."""
    import librosa
    y, sr = librosa.load(str(wav_path), sr=22050, mono=True)
    env = librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop)
    fps = sr / hop
    block = int(round(5 * fps))
    n_blocks = int(np.ceil(len(env) / block))
    ref = np.array([np.percentile(env[j * block:(j + 1) * block], 98) for j in range(n_blocks)])
    ref = np.maximum.reduce([np.roll(ref, s) for s in (-1, 0, 1)])
    ref = np.maximum(ref, 0.2 * np.percentile(env, 98))     # silence never inflates
    norm = np.repeat(ref, block)[:len(env)]
    env = env / (norm + 1e-9)
    return np.clip(env, 0, 1).astype(np.float32), fps


def piece_envelopes(ctx, cache: Path):
    """One onset envelope per kit piece from the DrumSep stems (the drums stem for every piece
    when DrumSep did not run), cached next to the tab."""
    if cache.exists():
        z = np.load(cache)
        return {p: z[p] for p in PIECES}, float(z["fps"])
    stage = lambda n: json.loads(Path(ctx.stage_json(n)).read_text(encoding="utf-8"))  # noqa: E731
    drumsep = stage("drumsep")
    envs, fps = {}, None
    if drumsep.get("status") == "ok":
        stems = drumsep["data"]["stems"]
        stem_env = {}
        for piece, names in STEM_FOR_PIECE.items():
            acc = None
            for n in names:
                if n not in stems:
                    continue
                if n not in stem_env:
                    stem_env[n], fps = onset_envelope(Path(stems[n]))
                acc = stem_env[n] if acc is None else np.maximum(acc[:len(stem_env[n])], stem_env[n][:len(acc)])
            envs[piece] = acc
    if any(envs.get(p) is None for p in PIECES):
        drums, fps = onset_envelope(Path(stage("separate4")["data"]["stems"]["drums"]))
        for p in PIECES:
            if envs.get(p) is None:
                envs[p] = drums
    cache.parent.mkdir(parents=True, exist_ok=True)
    np.savez(cache, fps=fps, **envs)
    return envs, fps


def env_at(env: np.ndarray, fps: float, times: np.ndarray, halfwin_s: float = 0.03) -> np.ndarray:
    """Max of the envelope within +-halfwin_s of each time (0 outside the audio)."""
    w = max(1, int(round(halfwin_s * fps)))
    idx = np.round(times * fps).astype(int)
    out = np.zeros(idx.shape, np.float32)
    ok = (idx >= 0) & (idx < len(env))
    for d in range(-w, w + 1):
        j = np.clip(idx + d, 0, len(env) - 1)
        out = np.where(ok, np.maximum(out, env[j]), out)
    return out


def tempo_track(beats: np.ndarray, duration: float, halfwin: int = 8):
    """Local beat period per time bin: the median of the map's beat intervals in a +-halfwin-beat
    window (a run of spurious extra beats does not move it), interpolated over time."""
    d = np.diff(beats)
    li = np.array([np.median(d[max(0, k - halfwin):min(len(d), k + halfwin)]) for k in range(len(beats))])
    t = np.arange(0.0, duration + DT, DT)
    return t, np.interp(t, beats, li)


def bar_hits(bar: dict):
    """(offsets in tab beats, piece index, weight) for one bar's hits."""
    offs, pid, wts = [], [], []
    for piece, fracs in bar["hits"].items():
        for f in fracs:
            offs.append(f * bar["beats"])
            pid.append(PIECES.index(piece))
            wts.append(WEIGHT[piece])
    return np.array(offs), np.array(pid), np.array(wts, np.float32)


def bar_scores(bars, t, li_t, envs, fps):
    """score[i, rate, time bin]: weighted mean stem-onset strength at the bar's hits when it starts there."""
    T = len(t)
    score = np.zeros((len(bars), len(RATES), T), np.float32)
    for i, b in enumerate(bars):
        offs, pid, wts = bar_hits(b)
        if len(offs) == 0:
            continue
        for ri, r in enumerate(RATES):
            times = t[:, None] + (offs[None, :] * r) * li_t[:, None]
            vals = np.zeros(times.shape, np.float32)
            for p in set(pid.tolist()):
                cols = np.where(pid == p)[0]
                vals[:, cols] = env_at(envs[PIECES[p]], fps, times[:, cols].ravel()).reshape(T, len(cols))
            score[i, ri] = (vals * wts[None, :]).sum(axis=1) / wts.sum()
    return score


def align(bars, t, li_t, envs, fps, slack_bins=6, slack_pen=0.015, beat_pen=0.35, bar_pen=0.45, r_pen=0.5):
    """Viterbi over (start time bin, rate) per bar. Moves between consecutive bars: slack of up to
    slack_bins either way (ramp cost), a tab beat either way (beat_pen), and at a tab line break one
    or two bars either way (bar_pen each). Returns per-bar placements and the score table."""
    T, n = len(t), len(bars)
    score = bar_scores(bars, t, li_t, envs, fps)
    NEG = np.float32(-1e9)
    best = np.full((n, len(RATES), T), NEG, np.float32)
    src_t = np.zeros((n, len(RATES), T), np.int32)
    src_r = np.zeros((n, len(RATES), T), np.int8)
    src_move = np.zeros((n, len(RATES), T), np.int8)      # 0 slack, +-1 beat, +-2/+-3 one/two bars
    best[0] = score[0]
    idx = np.arange(T)
    for i in range(1, n):
        bp = bars[i - 1]["beats"]
        new_block = bars[i]["block"] != bars[i - 1]["block"] or bars[i]["repeat"] != bars[i - 1]["repeat"]
        for ri in range(len(RATES)):
            cand = best[i, ri]
            for rp, rprev in enumerate(RATES):
                dur = np.round(bp * rprev * li_t / DT).astype(int)          # the previous bar's length, read at the arrival time
                beat = np.round(rprev * li_t / DT).astype(int)
                moves = [(0, np.zeros(T, int), 0.0), (1, beat, beat_pen), (-1, -beat, beat_pen)]
                if new_block:
                    moves += [(2, dur, bar_pen), (-2, -dur, bar_pen), (3, 2 * dur, 2 * bar_pen), (-3, -2 * dur, 2 * bar_pen)]
                    # a tab that writes a repeated passage once: the record goes on for 4, 8, 12 or 16 bars
                    moves += [(3 + m, m * dur, 2 * bar_pen + 0.08 * (m - 2)) for m in (4, 8, 12, 16)]
                pen_r = 0.0 if rp == ri else r_pen
                prev = best[i - 1, rp]
                for kind, extra, pen in moves:
                    src0 = idx - dur - extra
                    for d in range(-slack_bins, slack_bins + 1):
                        src = src0 - d
                        valid = (src >= 0) & (src < T)
                        vals = np.where(valid, prev[np.clip(src, 0, T - 1)] - (pen_r + pen + slack_pen * abs(d)), NEG)
                        better = vals > cand
                        if better.any():
                            cand[better] = vals[better]
                            src_t[i, ri, better] = src[better]
                            src_r[i, ri, better] = rp
                            src_move[i, ri, better] = kind
            best[i, ri] = cand + score[i, ri]
    ri, k = np.unravel_index(int(np.argmax(best[-1])), best[-1].shape)
    total = float(best[-1, ri, k])
    out: list = [None] * n
    for i in range(n - 1, -1, -1):
        out[i] = {"bin": int(k), "r": RATES[ri], "score": float(score[i, ri, k]), "move": 0}
        if i == 0:
            break
        move = int(src_move[i, ri, k])
        k, ri = int(src_t[i, ri, k]), int(src_r[i, ri, k])
        out[i]["move"] = move
    return out, total, score


MOVE_NAMES = {0: "", 1: "+1 beat", -1: "-1 beat", 2: "+1 bar", -2: "-1 bar", 3: "+2 bars", -3: "-2 bars",
              7: "+4 bars", 11: "+8 bars", 15: "+12 bars", 19: "+16 bars"}


def place_hits(bars, placement, t, li_t):
    """Tab events in seconds per piece; start time, rate, period and score on the bar dicts."""
    events = {p: [] for p in PIECES}
    for b, pl in zip(bars, placement):
        k, r = pl["bin"], pl["r"]
        b["start_s"] = float(t[k])
        b["rate"] = r
        b["period_s"] = float(li_t[k] * r)
        b["end_s"] = b["start_s"] + b["beats"] * b["period_s"]
        b["score"] = pl["score"]
        b["move"] = pl["move"]
        for piece, fracs in b["hits"].items():
            for f in fracs:
                events[piece].append(b["start_s"] + f * b["beats"] * b["period_s"])
    for p in events:
        events[p].sort()
    return events


# ---------------------------------------------------------------- scoring

def match_count(tab: list[float], src: list[float], tol: float) -> int:
    src = sorted(src)
    used = np.zeros(len(src), bool)
    j = matched = 0
    for x in sorted(tab):
        while j < len(src) and src[j] < x - tol:
            j += 1
        best, bd, jj = None, tol + 1e-9, j
        while jj < len(src) and src[jj] <= x + tol:
            if not used[jj] and abs(src[jj] - x) < bd:
                best, bd = jj, abs(src[jj] - x)
            jj += 1
        if best is not None:
            used[best] = True
            matched += 1
    return matched


def prf(tab: list[float], src: list[float], tol: float) -> dict:
    m = match_count(tab, src, tol)
    p = m / len(src) if src else (1.0 if not tab else 0.0)
    r = m / len(tab) if tab else (1.0 if not src else 0.0)
    f = 2 * p * r / (p + r) if (p + r) else 0.0
    return {"n_tab": len(tab), "n_src": len(src), "matched": m, "precision": round(p, 3), "recall": round(r, 3), "f1": round(f, 3)}


def within(times: list[float], a: float, b: float) -> list[float]:
    return [x for x in times if a <= x < b]


def load_sources(ctx, song_map: dict) -> dict[str, dict[str, list[float]]]:
    def stage(name):
        p = Path(ctx.stage_json(name))
        return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None
    src: dict[str, dict[str, list[float]]] = {p: {} for p in PIECES}
    adtof = stage("drums_adtof")
    if adtof and adtof.get("status") == "ok":
        for key, name in (("on_drums_stem", "adtof_stem"), ("on_mix", "adtof_mix")):
            for piece, ev in adtof["data"].get(key, {}).items():
                if piece in src:
                    src[piece][name] = [float(e[0]) for e in ev]
    onsets = stage("drums_onsets")
    if onsets and onsets.get("status") == "ok":
        pieces = onsets["data"]["pieces"]
        for piece in ("kick", "snare", "hihat", "toms"):
            if piece in pieces:
                src[piece]["drumsep_onsets"] = [float(e[0]) for e in pieces[piece]]
        if "crash" in pieces:
            src["cymbals"]["drumsep_crash"] = [float(e[0]) for e in pieces["crash"]]
        if "ride" in pieces or "crash" in pieces:
            src["cymbals"]["drumsep_onsets"] = sorted(float(e[0]) for e in pieces.get("ride", []) + pieces.get("crash", []))
    for stage_name in ("notes_muscriptor_medium", "notes_muscriptor", "notes_muscriptor_small"):
        ms = stage(stage_name)
        if ms and ms.get("status") == "ok" and "drums" in ms["data"].get("notes", {}):
            name = f"muscriptor-{ms['data'].get('variant') or 'base'}"
            hits: dict[str, list[float]] = {}
            for on, off, pitch in ms["data"]["notes"]["drums"]:
                piece = GM_KIT.get(int(pitch))
                if piece:
                    hits.setdefault(piece, []).append(float(on))
            for piece, ts in hits.items():
                src[piece][name] = sorted(ts)
    for piece in PIECES:
        part = song_map["parts"].get(piece)
        if part and part.get("events"):
            src[piece]["map"] = [float(e[0]) for e in part["events"]]
    return src


def signed_nearest(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    """a - (the element of sorted b nearest to each a)."""
    j = np.clip(np.searchsorted(b, a), 1, len(b) - 1)
    left, right = a - b[j - 1], a - b[j]
    return np.where(abs(left) <= abs(right), left, right)


def grid_audit(bars, grid: dict, sections: list, tol: float = 0.06):
    """The tab's beats (bar start + j * period) against the map's beat list and downbeats, and per
    map section the median signed offset of the tab's beats to the map's nearest beats and of the
    tab's bar starts to the map's nearest downbeats, in beats (negative: the map is late)."""
    tab_beats, tab_downbeats, periods, db_periods = [], [], [], []
    for b in bars:
        if not b["hits"]:
            continue   # silent intro bars say nothing about the pulse
        for j in range(b["beats"]):
            tab_beats.append(b["start_s"] + j * b["period_s"])
            periods.append(b["period_s"])
        tab_downbeats.append(b["start_s"])
        db_periods.append(b["period_s"])
    tab_beats, periods = np.array(tab_beats), np.array(periods)
    tab_downbeats, db_periods = np.array(tab_downbeats), np.array(db_periods)
    map_beats = np.array(grid["beats"])
    map_db = np.array(grid["downbeats"])
    lo, hi = tab_beats.min(), tab_beats.max()

    def nearest(a, b):
        return abs(signed_nearest(a, b))

    tab_hit = nearest(tab_beats, map_beats) <= tol
    mb_in = map_beats[(map_beats >= lo) & (map_beats <= hi)]
    map_hit = nearest(mb_in, tab_beats) <= tol
    db_on = nearest(tab_downbeats, map_db) <= tol
    beat_off = signed_nearest(tab_beats, map_beats) / periods
    db_off = signed_nearest(tab_downbeats, map_db) / db_periods
    per_section = []
    for sec in sections:
        m = (tab_beats >= sec["start"]) & (tab_beats < sec["end"])
        md = (tab_downbeats >= sec["start"]) & (tab_downbeats < sec["end"])
        if m.sum() < 4:
            continue
        per_section.append({"section": sec["label"], "n_beats": int(m.sum()),
                            "beat_offset_beats": round(float(np.median(beat_off[m])), 2),
                            "beats_within_tol": round(float(tab_hit[m].mean()), 2),
                            "bar_offset_beats": round(float(np.median(db_off[md])), 2) if md.any() else None,
                            "bars_on_downbeats": round(float(db_on[md].mean()), 2) if md.any() else None})
    # time ranges where the map has beats the tab does not (double-time runs) or misses tab beats
    extra = mb_in[~map_hit]
    missing = tab_beats[~tab_hit]

    def ranges(ts, gap=1.0):
        out, start, prev = [], None, None
        for x in ts:
            if start is None:
                start = prev = x
            elif x - prev > gap:
                out.append((start, prev))
                start = prev = x
            else:
                prev = x
        if start is not None:
            out.append((start, prev))
        return out
    return {"tab_beats": len(tab_beats), "tab_beats_on_map_beats": int(tab_hit.sum()),
            "map_beats_in_span": len(mb_in), "map_beats_on_tab_beats": int(map_hit.sum()),
            "tab_bar_starts_on_map_downbeats": int(db_on.sum()), "tab_bars": len(tab_downbeats),
            "map_extra_beat_runs": [(round(a, 1), round(b, 1)) for a, b in ranges(extra)],
            "tab_beats_unmatched_runs": [(round(a, 1), round(b, 1)) for a, b in ranges(missing)],
            "per_section": per_section}


# ---------------------------------------------------------------- main

def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("slug")
    ap.add_argument("tab", type=Path)
    ap.add_argument("--tolerance-ms", type=float, default=70.0)
    ap.add_argument("--json", type=Path, default=None)
    ap.add_argument("--verbose", action="store_true")
    args = ap.parse_args()
    tol = args.tolerance_ms / 1000.0

    ctx = track_context(args.slug)
    song_map = json.loads((MAPS_DIR / f"{args.slug}.json").read_text(encoding="utf-8"))
    grid = song_map["grid"]
    duration = float(song_map["track"]["duration_s"])

    bars, warnings = parse_tab(args.tab.read_text(encoding="utf-8"))
    n_beats_tab = sum(b["beats"] for b in bars)
    print(f"tab: {len(bars)} bars, {n_beats_tab} beats, meters {dict(Counter(b['beats'] for b in bars))}, "
          f"resolutions {dict(Counter(b['cpb'] for b in bars))}; map: {len(grid['bars'])} bars, {len(grid['beats'])} beats, "
          f"meters {grid['meter_histogram']}")
    ambiguous = [b for b in bars if b["cpb"] is None or (b["margin"] < 0.5 and not b["forced"])]
    if ambiguous:
        print("bars read with low confidence (width -> beats x chars/beat, margin; None = width is no clean multiple):")
        for b in ambiguous:
            print(f"  bar {b['i']:3d} block {b['block']:2d} [{b['section']}] width {b['width']:2d} -> {b['beats']} x {b['cpb']} (margin {b['margin']:.2f})")
    for w in warnings:
        print("  warning:", w)

    # alignment
    t, li_t = tempo_track(np.array(grid["beats"], float), duration)
    envs, fps = piece_envelopes(ctx, args.tab.parent / "onset-envelopes.npz")
    placement, total, _ = align(bars, t, li_t, envs, fps)
    events = place_hits(bars, placement, t, li_t)
    rates = Counter(b["rate"] for b in bars)
    moves = [(b["i"], round(b["start_s"], 2), MOVE_NAMES[b["move"]]) for b in bars if b["move"]]
    first_hit = min((x for ts in events.values() for x in ts), default=float("nan"))
    scored = [b["score"] for b in bars if b["hits"]]
    print(f"alignment: {len(scored)} bars with hits, mean placement score {np.mean(scored):.2f} (1 = every hit on a stem onset); "
          f"first tab hit {first_hit:.2f}s; rate 1x in {rates.get(1, 0)} bars, 2x in {rates.get(2, 0)} bars")
    weak = [(b["i"], round(b["start_s"], 1), round(b["score"], 2)) for b in bars if b["hits"] and b["score"] < 0.3]
    if weak:
        print(f"  {len(weak)} bars placed with score < 0.3 (tab or placement doubtful there): "
              + ", ".join(f"bar {i} at {x}s ({s})" for i, x, s in weak[:14]) + (" ..." if len(weak) > 14 else ""))
    if moves:
        print(f"  {len(moves)} jumps between consecutive bars (a dropped/extra beat, or a tab line a bar short/long): "
              + ", ".join(f"bar {i} at {x}s {m}" for i, x, m in moves))
    flips = [(b["i"], b["start_s"], b["rate"]) for j, b in enumerate(bars) if j and b["rate"] != bars[j - 1]["rate"]]
    if flips:
        print("  rate changes: " + ", ".join(f"bar {i} at {x:.1f}s -> {r}x" for i, x, r in flips))

    map_sections = song_map["structure"]["sections"]
    sections = [{"label": "song", "start": 0.0, "end": duration, "bars": "all"}]
    for s in map_sections:
        sections.append({"label": f"{s['label']}@{s['start']:.0f}s", "start": s["start"], "end": s["end"], "bars": f"{s['bar_start']}-{s['bar_end']}"})

    # the grid audit: the tab's beats against the map's
    audit = grid_audit(bars, grid, sections[1:])
    print(f"grid audit (+-60 ms, bars with hits): {audit['tab_beats_on_map_beats']}/{audit['tab_beats']} tab beats have a map beat; "
          f"{audit['map_beats_on_tab_beats']}/{audit['map_beats_in_span']} map beats in the tab's span have a tab beat; "
          f"{audit['tab_bar_starts_on_map_downbeats']}/{audit['tab_bars']} tab bar starts are map downbeats")
    print(f"  {'section':14s} {'beats':>5s}  {'beat offset':>11s}  {'within 60ms':>11s}  {'bar offset':>10s}  {'on downbeat':>11s}   (median tab - map, in beats; negative = the map is late)")
    for row in audit["per_section"]:
        print(f"  {row['section']:14s} {row['n_beats']:5d}  {row['beat_offset_beats']:+11.2f}  {row['beats_within_tol']:11.2f}  "
              f"{(row['bar_offset_beats'] if row['bar_offset_beats'] is not None else float('nan')):+10.2f}  {(row['bars_on_downbeats'] if row['bars_on_downbeats'] is not None else float('nan')):11.2f}")
    if audit["map_extra_beat_runs"] and args.verbose:
        print("  map beats with no tab beat: " + ", ".join(f"{a}-{b}s" for a, b in audit["map_extra_beat_runs"]))

    # tab sections vs map sections
    tab_sections = [(b["section"], b["start_s"], b["i"]) for j, b in enumerate(bars)
                    if j == 0 or b["section"] != bars[j - 1]["section"]]
    print("tab sections vs the nearest map section start:")
    for name, x, i in tab_sections:
        nearest = min(map_sections, key=lambda s: abs(s["start"] - x))
        print(f"  {str(name):16s} tab bar {i:3d} at {x:7.2f}s   map: {nearest['label']}@{nearest['start']:.1f} ({nearest['start'] - x:+.1f}s)")

    # per-bar meter agreement where both put a downbeat
    agree = []
    map_bars = grid["bars"]
    starts = np.array([mb["start"] for mb in map_bars])
    for b in bars:
        j = int(np.argmin(np.abs(starts - b["start_s"])))
        if abs(starts[j] - b["start_s"]) < 0.06:
            agree.append((b["beats"] * b["rate"], map_bars[j]["n_beats"]))
    if agree:
        same = sum(1 for a, m in agree if a == m)
        print(f"beat count agreement on shared downbeats: {same}/{len(agree)} bars; disagreements tab>map {dict(Counter(f'{a}>{m}' for a, m in agree if a != m))}")

    # scoring
    sources = load_sources(ctx, song_map)
    results: dict = {}
    print(f"\nscores: F1 at +-{args.tolerance_ms:.0f} ms (source hit count); 'map' is the lane as assembled; "
          f"the tab marks crashes only, so for cymbals read recall")
    for piece in PIECES:
        names = list(sources[piece])
        if not names or not events[piece]:
            continue
        results[piece] = {}
        hdr = f"{'section':14s} {'n_tab':>5s}  " + "  ".join(f"{n:>16s}" for n in names)
        print(f"\n== {piece}\n{hdr}")
        for sec in sections:
            tab_ev = within(events[piece], sec["start"], sec["end"])
            row, cells = {}, []
            for n in names:
                r = prf(tab_ev, within(sources[piece][n], sec["start"], sec["end"]), tol)
                row[n] = r
                cells.append(f"{r['precision']:.2f}/{r['recall']:.2f} {r['n_src']:4d}" if args.verbose else f"{r['f1']:.2f} ({r['n_src']:4d})")
            results[piece][sec["label"]] = row
            if tab_ev or any(row[n]["n_src"] for n in names):
                print(f"{sec['label']:14s} {len(tab_ev):5d}  " + "  ".join(f"{c:>16s}" for c in cells))
    print("\nbest source per section (F1) against the map lane's F1 (sections with 4+ tab hits):")
    for piece in PIECES:
        if piece not in results:
            continue
        print(f"  {piece}:")
        for sec in sections[1:]:
            row = results[piece][sec["label"]]
            n_tab = next(iter(row.values()))["n_tab"] if row else 0
            if n_tab < 4:
                continue
            best = max((n for n in row if n != "map"), key=lambda n: row[n]["f1"])
            mapf = row.get("map", {}).get("f1", float("nan"))
            flag = "  <- better than the lane" if row[best]["f1"] >= mapf + 0.1 else ""
            print(f"    {sec['label']:14s} {best:18s} {row[best]['f1']:.2f}   map {mapf:.2f}{flag}")

    if args.json:
        out = {"slug": args.slug, "tab": str(args.tab), "tolerance_ms": args.tolerance_ms,
               "tab_bars": [{k: v for k, v in b.items() if k not in ("hits", "positions", "hat_pos")} for b in bars],
               "tab_events": events, "warnings": warnings,
               "alignment": {"score": total, "rates": dict(rates), "moves": moves, "mean_bar_score": float(np.mean(scored)) if scored else None},
               "grid_audit": audit, "sections": sections, "results": results}
        args.json.parent.mkdir(parents=True, exist_ok=True)
        args.json.write_text(json.dumps(out, indent=1), encoding="utf-8")
        print(f"\nwrote {args.json}")


if __name__ == "__main__":
    main()
