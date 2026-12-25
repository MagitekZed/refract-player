"""Assemble a song map (schema 1.0, docs/SONG-MAP-SCHEMA.md) from the cached stage records.

Two files come out of one assembly:
- maps/<slug>.json       the song map: one source per lane, trust tiers, no comparison material;
- maps/<slug>.eval.json  the sidecar for the viewer: every alternate the assembler did not pick, the
                         other MuScriptor sizes, the raw downbeats, the per-section similarity vectors.
A third file, maps/<slug>.verdicts.json, is read here and written only by the viewer (verdicts.py).
"""
from __future__ import annotations

import os

import json
import platform
from datetime import datetime, timezone
from pathlib import Path

from . import __version__
from .config import TrackContext, MAPS_DIR
from .grid import build_grid, bar_index_fn, refine_grid_phase, correct_beat_phase, vote_bar_phase
from .selection import choose_kit_source
from .moments import derive_moments
from .reads import load_npy, read_json
from .trajectory import compute_trajectory
from .verdicts import Verdicts, apply_section_sources, section_key

SCHEMA_VERSION = "1.2"   # 1.1 (2026-11-09): the `sub` lane and envelopes.db.sub; 1.2 (2026-11-16): `voice`
EVAL_SCHEMA_VERSION = "1.0-eval"

# GM drum pitches -> kit pieces (used for MuScriptor's drum track)
GM_KIT = {35: "kick", 36: "kick", 37: "snare", 38: "snare", 40: "snare", 39: "snare",
          42: "hihat", 44: "hihat", 46: "hihat",
          41: "toms", 43: "toms", 45: "toms", 47: "toms", 48: "toms", 50: "toms",
          49: "cymbals", 51: "cymbals", 52: "cymbals", 53: "cymbals", 55: "cymbals", 57: "cymbals", 59: "cymbals"}

KIT_PIECES = ("kick", "snare", "hihat", "toms", "cymbals")
PITCHED_LANES = ("bass", "guitar", "piano", "other", "vocals")
# Trust tiers (docs/PLAN.md): vocal pitch is a prior (Basic Pitch on the vocal stem, bleed blips,
# alignment unverified); every other lane's events are measured.
PRIOR_LANES = ("vocals",)
VOCAL_GATE_DB = -20.0   # a vocal-stem note this far below the mix is bleed (section 13: sung passages sit within ~10 dB)
VOCAL_ABSENT_GAP_DB = 18.0   # a vocal stem that never comes within this of the mix has no singer (Vagrant Story: 20 dB)
VOCAL_MIN_NOTES = 20
VOCAL_MAX_POLYPHONY = 6   # more voice notes than this at one onset is a decoder burst, not singing (section 14)
VOCAL_FILL_REF_DB = 4.0   # a dark bar whose stem sits within this of the song's own sung level is a miss, not a rest
VOCAL_FILL_MIN_NOTES = 3  # Basic Pitch notes of at least VOCAL_FILL_MIN_DUR in the bar before it counts as heard
VOCAL_FILL_MIN_DUR = 0.1


def _fill_vocal_gaps(part: dict, bp_notes: list, bars: list, envelopes: dict, hop: float) -> dict | None:
    """Splice Basic Pitch's notes into bars where the stem run is dark although the vocal stem sits at
    the song's own sung level (the median stem-minus-mix at the lane's notes) and Basic Pitch on the same
    stem hears sustained notes. MuScriptor passes over a phrase now and then while the stem is loud
    (Get Lucky's falsetto line at 2:35-2:39; One's verse lines at 1:49, 2:20, 3:08; section 14). The
    rule is the kit checker's splice-in with the stem's level as the evidence and Basic Pitch as the
    second transcriber; the filled bars are listed under `splices` and `fill_in`. Gaps shorter than a
    bar are not reached."""
    import numpy as np
    env_name = part.get("stem_envelope") or "vocals"
    if env_name not in envelopes or "mix" not in envelopes or not part["notes"]:
        return None
    d = np.asarray(envelopes[env_name], dtype=float) - np.asarray(envelopes["mix"], dtype=float)
    lane = np.array(sorted(n[0] for n in part["notes"]))
    ref = float(np.median([d[min(int(t / hop), len(d) - 1)] for t in lane]))
    bp_sorted = sorted(n for n in bp_notes if n[1] - n[0] >= VOCAL_FILL_MIN_DUR)
    bp_on = np.array([n[0] for n in bp_sorted])
    spans, added = [], []
    for b in bars:
        if not b.get("has_grid", True) or b.get("pickup"):
            continue
        a, e = b["start"], b["end"]
        if np.searchsorted(lane, e) - np.searchsorted(lane, a) > 0:
            continue
        i0, i1 = int(np.searchsorted(bp_on, a)), int(np.searchsorted(bp_on, e))
        if i1 - i0 < VOCAL_FILL_MIN_NOTES:
            continue
        seg = d[int(a / hop):max(int(e / hop), int(a / hop) + 1)]
        if float(np.median(seg)) < ref - VOCAL_FILL_REF_DB:
            continue
        notes = [[round(float(n[0]), 3), round(float(n[1]), 3), int(n[2]), 0] for n in bp_sorted[i0:i1]]
        added.extend(notes)
        if spans and abs(a - spans[-1]["end"]) < 0.05:
            spans[-1]["end"] = round(e, 3)
            spans[-1]["bars"][1] = b["i"]
            spans[-1]["notes"] += len(notes)
        else:
            spans.append({"start": round(a, 3), "end": round(e, 3), "bars": [b["i"], b["i"]], "notes": len(notes)})
    result = {"source": "basicpitch@vocals_stem", "sung_level_db": round(ref, 1), "within_db": VOCAL_FILL_REF_DB,
              "bars": sum(s["bars"][1] - s["bars"][0] + 1 for s in spans), "notes": len(added), "spans": spans}
    if added:
        part["notes"] = sorted(part["notes"] + added)
        part["splices"] = (part.get("splices") or []) + [
            {"section": f"bars {s['bars'][0] + 1}-{s['bars'][1] + 1}", "start": s["start"], "end": s["end"],
             "source": "basicpitch@vocals_stem", "notes": s["notes"],
             "reason": "the lane is dark while the stem is at sung level and Basic Pitch hears sustained notes"} for s in spans]
    return result


def _drop_vocal_glitches(notes: list, max_poly: int = VOCAL_MAX_POLYPHONY) -> tuple[list, int, int]:
    """MuScriptor's voice-only run on the stem now and then dumps a burst of zero-length notes at one
    instant (Get Lucky: 1091 notes at 121.25 s; In Da Club: 738 at 15.73 s; Amaranth: 1175 at 183.0 s),
    pitches 25-104, a decoder glitch rather than anything sung. Zero-length notes go, and so does every
    note of an onset that still carries more than max_poly notes. Returns (kept, n_zero, n_burst)."""
    from collections import Counter
    nonzero = [n for n in notes if n[1] - n[0] > 0.0]
    n_zero = len(notes) - len(nonzero)
    per_onset = Counter(round(n[0], 2) for n in nonzero)
    kept = [n for n in nonzero if per_onset[round(n[0], 2)] <= max_poly]
    return kept, n_zero, len(nonzero) - len(kept)
# the drums stem split by band (loudness stage): which band carries each piece, and which other lane
# shares the band, so a transient that lane already accounts for is not evidence for this piece
PIECE_BAND = {"kick": "low", "snare": "mid", "toms": "mid", "hihat": "high", "cymbals": "high"}
SPLICE_IN_PIECES = ("kick", "snare", "hihat")
BAND_PARTNERS = {"kick": (), "snare": ("toms",), "toms": ("snare",), "hihat": ("cymbals",), "cymbals": ("hihat",)}


def _near_sorted(arr, t: float, tol: float) -> bool:
    import bisect
    j = bisect.bisect_left(arr, t)
    return (j < len(arr) and arr[j] - t <= tol) or (j > 0 and t - arr[j - 1] <= tol)


# The kit back late from a rest (2026-11-18). The owner, of Move Along's bars 77-78: "the camera cuts to a close up
# on the drummer, and there is a drum fill as the music kicks up, but he didn't move". The lanes' source
# (MuScriptor, by policy) has no kit hit for 19.9 s there and comes back at 170.2 s; the checker (ADTOF on the mix)
# has the fill before it, nine hits from 168.2 s, and the drums stem's own bands have a transient under every one.
# The checker's splice-in below works in windows of four bars and asks eight of its hits against one of the
# lane's, so a fill of two seconds is never reached.
# Only the return. The same witnesses over every hole of the kit (a second and more dark, the stem playing) fill 73
# holes in 25 of 70 songs, most of them five-second pieces the transcriber gave back empty in the middle of a
# groove, and they move the reading's sections in eight songs (Becoming Insane's bar before its first drop among
# them). Those holes are the read-time carry's (planner/src/kit-carry.ts) until the owner has judged the eight.
KIT_RETURN_QUIET_S = 2.0      # the lane and the checker both without a hit this long: the kit has stopped
KIT_RETURN_GAP_S = 0.75       # the checker's hits no further apart than this are one run
KIT_RETURN_LEAD_S = 0.75      # ... and a run that ends this near the lane's next hit is the kit coming back
KIT_RETURN_EDGE_S = 0.08      # a checker hit this near a lane's hit is that hit heard again
KIT_RETURN_BAND_TOL_S = 0.05  # a checker hit stands where the piece's band of the stem has a transient this near
KIT_RETURN_LEVEL_DB = 8.0     # ... and the stem there is within this of the level the kit plays at
KIT_RETURN_FLOOR_DB = -35.0   # a kit whose own hits sit below this in the stem is no yardstick (lanes of bleed)
KIT_RETURN_MIN_HITS = 3       # a return is this many hits and more


def _late_returns(parts: dict, kit_candidates: dict, band_onsets: dict | None, drum_transients: list,
                  envelopes: dict | None, hop: float, primary: str) -> dict | None:
    """Splice the checker's hits in where the kit comes back from a rest before the lanes do. The rest: no hit in
    any kit lane, and none of the checker's that stands, for KIT_RETURN_QUIET_S and more. The return: the checker's
    hits from there on, no two more than KIT_RETURN_GAP_S apart, up to within KIT_RETURN_LEAD_S of the lanes' own
    next hit, KIT_RETURN_MIN_HITS of them and more. A checker hit stands where it has both of the stem's own
    witnesses: a transient of its piece's band within KIT_RETURN_BAND_TOL_S, and the stem's level within
    KIT_RETURN_LEVEL_DB of the level the kit's own hits sit at (the median of the stem's envelope at them). Kick,
    snare and hi-hat only, as the window rule (ADTOF's toms and cymbals lost against the tabs), into lanes the
    primary source fills. The returns are listed in the result and under each lane's `splices`."""
    import bisect

    import numpy as np
    if not envelopes or "drums" not in envelopes:
        return None
    kit = sorted(e[0] for q in KIT_PIECES if q in parts for e in parts[q]["events"])
    if len(kit) < 8:
        return None
    env = np.nan_to_num(np.asarray(envelopes["drums"], dtype=float), nan=-120.0)

    def level(t: float) -> float:
        seg = env[max(0, int((t - 0.05) / hop)):int((t + 0.15) / hop) + 1]
        return float(np.max(seg)) if seg.size else -120.0

    ref = float(np.median([level(t) for t in kit]))
    if ref < KIT_RETURN_FLOOR_DB:
        return None
    heard: list[tuple[float, str, list]] = []
    for piece in SPLICE_IN_PIECES:
        part = parts.get(piece)
        theirs = (kit_candidates.get(piece) or {}).get("adtof_mix")
        if not part or not theirs or not str(part.get("source", "")).startswith(primary):
            continue
        band = sorted((band_onsets or {}).get(PIECE_BAND[piece]) or []) or sorted(drum_transients or [])
        if not band:
            continue
        heard += [(float(e[0]), piece, list(e)) for e in theirs
                  if _near_sorted(band, e[0], KIT_RETURN_BAND_TOL_S) and level(e[0]) >= ref - KIT_RETURN_LEVEL_DB]
    heard.sort(key=lambda h: h[0])
    times = [h[0] for h in heard]
    returns = []
    for a, b in zip([0.0] + kit, kit):
        lo = a + KIT_RETURN_EDGE_S if a > 0 else 0.0
        j = bisect.bisect_right(times, b - KIT_RETURN_EDGE_S) - 1
        if j < 0 or times[j] < lo or b - times[j] > KIT_RETURN_LEAD_S:
            continue
        i = j
        while i > 0 and times[i - 1] >= lo and times[i] - times[i - 1] <= KIT_RETURN_GAP_S:
            i -= 1
        quiet = times[i] - (times[i - 1] if i > 0 and times[i - 1] >= lo else a)
        if quiet < KIT_RETURN_QUIET_S or j - i + 1 < KIT_RETURN_MIN_HITS:
            continue
        by_piece: dict[str, list] = {}
        for _t, piece, e in heard[i:j + 1]:
            by_piece.setdefault(piece, []).append(e)
        for piece, add in by_piece.items():
            part = parts[piece]
            part["events"] = sorted(part["events"] + add, key=lambda e: e[0])
            part["splices"] = (part.get("splices") or []) + [{
                "section": f"{add[0][0]:.1f}-{add[-1][0]:.1f} s", "start": round(add[0][0], 3), "end": round(add[-1][0], 3),
                "source": "adtof_mix", "hits": len(add),
                "reason": "the kit comes back from a rest before the lane does; the checker's hits stand on the stem's transients"}]
        returns.append({"start": round(times[i], 3), "end": round(times[j], 3), "quiet_s": round(quiet, 2),
                        "late_s": round(b - times[i], 2), "hits": {q: len(v) for q, v in by_piece.items()}})
    if not returns:
        return None
    return {"source": "adtof_mix", "kit_level_db": round(ref, 1), "within_db": KIT_RETURN_LEVEL_DB, "quiet_s": KIT_RETURN_QUIET_S,
            "hits": sum(sum(r["hits"].values()) for r in returns), "returns": returns}


def _stem_gap_db(envelopes: dict, name: str) -> float | None:
    """How far the stem's 99th-percentile level sits below the mix's (the measure _flag_weak_stems uses)."""
    import numpy as np
    if not envelopes or name not in envelopes or "mix" not in envelopes:
        return None
    return round(float(np.percentile(envelopes["mix"], 99)) - float(np.percentile(envelopes[name], 99)), 1)


def _load(ctx: TrackContext, stage: str):
    p = ctx.stage_json(stage)
    if not p.exists():
        return None, {"status": "not run"}
    d = read_json(p)
    meta = {k: d.get(k) for k in ("status", "model", "device", "runtime_s", "error", "started_at", "fallback_from_cuda")}
    return (d.get("data") if d.get("status") == "ok" else None), meta


def _downbeat_prob_at_beats(ctx: TrackContext, beats: dict):
    """Per-beat downbeat probability from the saved Beat This! frame logits (max over +-2 frames)."""
    import numpy as np
    p = ctx.stages_dir / "beats_logits.npy"
    if not p.exists() or not beats.get("beats"):
        return None
    L = load_npy(p)
    logits = L[1]
    fps = beats.get("fps", 50.0)
    sig = 1.0 / (1.0 + np.exp(-logits))
    out = []
    for t in beats["beats"]:
        i = int(np.clip(round(t * fps), 0, len(sig) - 1))
        out.append(float(sig[max(0, i - 2): i + 3].max()))
    return out


def _muscriptor_lag_ms(notes_by_instrument: dict, beats, onset_kicks=None) -> tuple[float, str]:
    """MuScriptor's event times carry a constant lag (its docs say up to ~25 ms; 10-30 ms here).
    Measured against the DrumSep kick onsets when there are enough of them (the median signed
    offset of each MuScriptor kick to the nearest onset within 80 ms): that is the quantity the
    kick union merges on, and the beat grid is a poor reference for syncopated kicks (on Amaranth
    it read -30 ms where the onsets read +16, and the shifted hits then doubled the kick lane).
    Falls back to the median offset of the kick and snare hits to the nearest beat.
    Returns (lag_ms, reference)."""
    import numpy as np
    drums = notes_by_instrument.get("drums", [])
    kicks = np.array(sorted(on for on, _off, pitch in drums if GM_KIT.get(pitch) == "kick"))
    if onset_kicks is not None and len(onset_kicks) >= 20 and len(kicks) >= 20:
        on = np.array(sorted(float(x) for x in onset_kicks))
        j = np.clip(np.searchsorted(on, kicks), 1, len(on) - 1)
        d = np.where(np.abs(kicks - on[j - 1]) < np.abs(kicks - on[j]), kicks - on[j - 1], kicks - on[j])
        d = d[np.abs(d) <= 0.08]
        if len(d) >= 20:
            return float(np.median(d) * 1000.0), "drumsep kick onsets"
    beats = np.asarray(beats, dtype=float)
    # the kick alone when it has enough hits: the small variant over-triggers the snare on some
    # material and dragged the estimate to -80 ms while its kicks sat within 10 ms of the grid
    hits = list(kicks) if len(kicks) >= 40 else [on for on, _off, pitch in drums if GM_KIT.get(pitch) in ("kick", "snare")]
    if len(beats) < 2 or len(hits) < 20:
        return 0.0, "none"
    t = np.array([x for x in hits if beats[0] <= x <= beats[-1]])
    i = np.clip(np.searchsorted(beats, t), 1, len(beats) - 1)
    near = np.where(np.abs(beats[i] - t) < np.abs(beats[i - 1] - t), beats[i], beats[i - 1])
    return float(np.median((t - near) * 1000.0)), "beat grid"


def _union_events(a: list, b: list, gap_s: float = 0.035) -> list:
    """Merge two percussive event lists ([t, vel]) keeping one event per cluster closer than gap_s;
    the velocity is the larger of the merged events."""
    allev = sorted([[float(t), float(v)] for t, v in a] + [[float(t), float(v)] for t, v in b])
    out: list = []
    for t, v in allev:
        if out and t - out[-1][0] < gap_s:
            out[-1][1] = max(out[-1][1], v)
        else:
            out.append([round(t, 3), round(v, 3)])
    return out


def _grid_agreement(times, beats, tol_ms: float = 30.0) -> float:
    """Fraction of onsets within tol of the nearest 16th-grid position (grid interpolated between
    the Beat This! beats). Measures timing consistency with the grid, not recall."""
    import numpy as np
    beats = np.asarray(beats, dtype=float)
    if len(times) == 0 or len(beats) < 2:
        return 0.0
    med = float(np.median(np.diff(beats)))
    tol = min(tol_ms / 1000.0, 0.08 * med)
    pos = np.interp(np.asarray(times, dtype=float), beats, np.arange(len(beats)), left=np.nan, right=np.nan)
    pos = pos[~np.isnan(pos)]
    if len(pos) == 0:
        return 0.0
    err = np.abs(pos * 4 - np.round(pos * 4)) / 4 * med
    return round(float(np.mean(err <= tol)), 3)


def _choose_kit_source(cands: dict[str, list], beats, piece: str | None = None, prefer: str | None = None) -> tuple[str, dict, dict]:
    """Plausibility ceiling + consensus among the sources, or the profile's policy source
    (refract_analysis.selection); the grid agreement of each source is recorded as information."""
    return choose_kit_source(cands, beats, piece or "", grid_agreement=lambda ts: _grid_agreement(ts, beats), prefer=prefer)


def _no_kit_spans(trajectory: list, grid: dict, min_bars: int = 2) -> list:
    spans, run = [], []
    for tb in trajectory:
        bar = grid["bars"][tb["i"]]
        if bar["has_grid"] and not tb.get("kit_active", True):
            run.append(bar)
        else:
            if len(run) >= min_bars:
                spans.append({"start": run[0]["start"], "end": run[-1]["end"], "bars": [run[0]["i"], run[-1]["i"]],
                              "reason": "pulse without kit"})
            run = []
    if len(run) >= min_bars:
        spans.append({"start": run[0]["start"], "end": run[-1]["end"], "bars": [run[0]["i"], run[-1]["i"]],
                      "reason": "pulse without kit"})
    return spans


def _relative_section_tags(char: dict):
    """Per section: tags scored against the song's own baseline (z-score of each tag's similarity
    across the sections). Absolute zero-shot similarity keys on the artist's sound; the relative view
    says which sections are calmer / denser / darker *for this song*. Returns per-section
    {"up": [[tag, z], ...], "down": [[tag, z], ...]} (top 3 each) or None."""
    import numpy as np
    secs = [c for c in char.get("sections", []) if c.get("sims")]
    tags = char.get("tag_list")
    if len(secs) < 3 or not tags:
        return None
    S = np.array([c["sims"] for c in secs], dtype=float)
    z = (S - S.mean(axis=0)) / (S.std(axis=0) + 1e-6)
    out = []
    for row in z:
        order = np.argsort(-row)
        out.append({"up": [[tags[i], round(float(row[i]), 2)] for i in order[:3]],
                    "down": [[tags[i], round(float(row[i]), 2)] for i in order[::-1][:3]]})
    return out


def _flag_weak_stems(parts: dict, envelopes: dict | None) -> None:
    """A part whose stem sits far below the mix for the whole song is mostly bleed (e.g. a 'piano'
    stem on a song without piano). Flag it so lanes and derived moments can be read with care."""
    import numpy as np
    if not envelopes or "mix" not in envelopes:
        return
    mix = np.asarray(envelopes["mix"], dtype=float)
    mix_top = float(np.percentile(mix, 99))
    for name, part in parts.items():
        env = envelopes.get(part.get("stem_envelope") or name)
        if not env:
            continue
        e = np.asarray(env, dtype=float)
        # 99th percentile: the level the stem reaches when it is actually playing, even if it plays
        # for only a few per cent of the song (toms); bleed-only stems never get near the mix.
        gap = mix_top - float(np.percentile(e, 99))
        part["stem_below_mix_db"] = round(gap, 1)
        if gap > 30.0:
            part["weak_stem"] = True


def _part_from_instrument(name: str) -> str:
    n = name.lower()
    if "bass" in n:
        return "bass"
    if "voice" in n or "vocal" in n or "sing" in n:
        return "vocals"
    if "guitar" in n:
        return "guitar"
    if "piano" in n or "keyboard" in n:
        return "piano"
    if "drum" in n:
        return "drums"
    return "other"


def _tiers(parts: dict) -> dict:
    """Trust tiers per layer (docs/PLAN.md): measured = consume directly; prior = a hint, never load-bearing."""
    return {
        "grid": "measured",
        "structure": {"boundaries": "measured", "label": "prior", "identity": "prior", "tags": "prior", "tags_relative": "measured"},
        "parts": {name: parts[name].get("tier", "prior" if name in PRIOR_LANES else "measured") for name in parts},
        "trajectory": "measured",
        "moments": "prior",
        "envelopes": "measured",
        "loudness": "measured",
        "harmony": "prior",
        "character": {"song_tags": "prior"},
        "voice": "prior",
    }


def assemble(ctx: TrackContext, profile: str = "medium") -> tuple[dict, dict]:
    """Returns (song map, eval sidecar)."""
    from .stages import PROFILES
    rules = PROFILES[profile]["sources"]
    prep, prep_meta = _load(ctx, "prepare")
    if prep is None:
        raise RuntimeError("prepare stage has not run; nothing to assemble")
    duration = prep["duration_s"]
    verdicts = Verdicts.load(ctx.slug) if not os.environ.get("REFRACT_NO_VERDICTS") else Verdicts.load("__none__")
    verdict_file = f"maps/{ctx.slug}.verdicts.json"

    provenance = {"generator": f"refract-analysis {__version__}", "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                  "machine": platform.system(), "layers": {}}

    profile_stages = set(PROFILES[profile]["stages"]) | set(rules.get("muscriptor", []))

    def layer(name, stage, extra=None):
        if stage not in profile_stages:
            return None   # a record from another profile's run is not this map's business
        data, meta = _load(ctx, stage)
        provenance["layers"][name] = {"stage": stage, **meta, **(extra or {})}
        return data

    # ---- grid
    beats = layer("grid", "beats")
    if beats:
        grid = build_grid(beats["beats"], beats["downbeats"], duration, beats["beat_confidence"],
                          downbeat_prob=_downbeat_prob_at_beats(ctx, beats))
    else:
        grid = build_grid([], [], duration)
    bars = grid["bars"]

    # ---- structure
    struct = layer("structure", "structure")
    bar_at = bar_index_fn(bars)
    sections, phrases = [], []
    if struct:
        import numpy as np
        starts = np.array([b["start"] for b in bars]) if bars else None

        def bar_range(a, b):
            if starts is None:
                return -1, -1
            bs = int(np.argmin(np.abs(starts - a)))
            be = max(bs, int(np.argmin(np.abs(starts - b))) - 1)
            return bs, be

        # SongFormer emits one segment per phrase-ish block (8 bars on a steady track) and repeats the
        # label; keep those as phrases, merge consecutive same-label blocks into sections.
        for i, seg in enumerate(struct["sections"]):
            bs, be = bar_range(seg["start"], seg["end"])
            phrases.append({"i": i, "label": seg["label"], "start": seg["start"], "end": seg["end"],
                            "bar_start": bs, "bar_end": be})
        for ph in phrases:
            if sections and sections[-1]["label"] == ph["label"] and abs(sections[-1]["end"] - ph["start"]) < 0.05:
                sections[-1]["end"] = ph["end"]
                sections[-1]["bar_end"] = ph["bar_end"]
                sections[-1]["phrases"].append(ph["i"])
            else:
                sections.append({"i": len(sections), "label": ph["label"], "start": ph["start"], "end": ph["end"],
                                 "bar_start": ph["bar_start"], "bar_end": ph["bar_end"], "phrases": [ph["i"]]})

    # ---- loudness / envelopes, and the drums stem's onset transients: the timing reference for
    # MuScriptor's lag and for the kit lock (model-free), and the gate for the vocals lane
    loud = layer("loudness", "loudness")
    envelopes = loud["envelopes_db"] if loud else None
    env_hop = loud["hop_s"] if loud else 0.1
    drum_transients = [e[0] for e in (loud or {}).get("onsets_drums", [])]

    # ---- parts: kit pieces, primary source chosen per piece by agreement with the beat grid
    parts, alternates = {}, {}
    adtof = layer("drums.adtof", "drums_adtof")
    onsets = layer("drums.onsets", "drums_onsets")
    kit_candidates: dict[str, dict[str, list]] = {}
    if adtof:
        for src_key, src_name in (("on_drums_stem", "adtof_stem"), ("on_mix", "adtof_mix")):
            if src_key == "on_drums_stem" and not rules["adtof_stem"]:
                continue
            for piece, ev in adtof.get(src_key, {}).items():
                kit_candidates.setdefault(piece, {})[src_name] = ev
    if onsets:
        pieces = onsets["pieces"]
        for piece in ("kick", "snare", "hihat", "toms"):
            if piece in pieces:
                kit_candidates.setdefault(piece, {})["drumsep_onsets"] = pieces[piece]
        if "ride" in pieces or "crash" in pieces:
            kit_candidates.setdefault("cymbals", {})["drumsep_onsets"] = sorted(pieces.get("ride", []) + pieces.get("crash", []))
        for extra in ("ride", "crash"):
            if extra in pieces:
                alternates[f"{extra}@drumsep_onsets"] = {"kind": "percussive", "events": pieces[extra]}
    ms_runs = []
    for stage_name, layer_name in (("notes_muscriptor", "notes.muscriptor"), ("notes_muscriptor_medium", "notes.muscriptor.medium"),
                                   ("notes_muscriptor_small", "notes.muscriptor.small")):
        if stage_name not in rules["muscriptor"]:
            continue
        d = layer(layer_name, stage_name, {"variant": None})
        if d:
            provenance["layers"][layer_name]["variant"] = d.get("variant")
            ms_runs.append(d)
    instruments_seen = {}
    primary_variant = None
    seen_variants = set()
    timing_corrections = {}
    for ms in ms_runs:
        variant = ms.get("variant")
        if variant in seen_variants:
            continue
        seen_variants.add(variant)
        is_primary = primary_variant is None
        if is_primary:
            primary_variant = variant
        onset_kicks = [e[0] for e in kit_candidates.get("kick", {}).get("drumsep_onsets", [])] or drum_transients
        lag, lag_ref = _muscriptor_lag_ms(ms["notes"], grid["beats"], onset_kicks)
        if lag_ref == "drumsep kick onsets" and not kit_candidates.get("kick", {}).get("drumsep_onsets"):
            lag_ref = "drums stem transients"
        shift = -lag / 1000.0 if abs(lag) >= 15.0 else 0.0
        timing_corrections[variant] = {"measured_lag_ms": round(lag, 1), "applied_shift_ms": round(shift * 1000.0, 1), "reference": lag_ref}
        notes_in = {inst: [[round(on + shift, 3), round(off + shift, 3), pitch] for on, off, pitch in notes]
                    for inst, notes in ms["notes"].items()} if shift else ms["notes"]
        grouped: dict[str, list] = {}
        drum_hits: dict[str, list] = {}
        inst_counts = {}
        for inst, notes in notes_in.items():
            part = _part_from_instrument(inst)
            inst_counts[inst] = len(notes)
            if part == "drums":
                for on, off, pitch in notes:
                    piece = GM_KIT.get(pitch)
                    if piece:
                        drum_hits.setdefault(piece, []).append([on, 1.0])
                continue
            for on, off, pitch in notes:
                grouped.setdefault(part, []).append([on, off, pitch, inst])
        if is_primary:
            instruments_seen = inst_counts
        inst_index = sorted(inst_counts)
        for part, notes in grouped.items():
            notes.sort()
            rec = {"kind": "pitched", "source": f"muscriptor-{variant}@mix",
                   "notes": [[a, b, c, inst_index.index(d)] for a, b, c, d in notes], "instruments": inst_index}
            if is_primary:
                parts[part] = rec
            else:
                alternates[f"{part}@muscriptor-{variant}"] = rec
        for piece, hits in drum_hits.items():
            if is_primary and piece in KIT_PIECES:
                kit_candidates.setdefault(piece, {})[f"muscriptor-{variant}"] = sorted(hits)
            else:
                alternates[f"{piece}@muscriptor-{variant}"] = {"kind": "percussive", "events": sorted(hits)}
    # Kick: the union of the DrumSep onsets and MuScriptor's kick hits (merged within 35 ms) is kept as
    # an alternate. It was the lane until 2026-11-07 (the onset detector tops out near 12 hits a bar in
    # One's double-kick bursts where MuScriptor finds all 16), but against the tabs it never beat the
    # best single source (One 0.84 vs MuScriptor 0.90, Amaranth 0.76 vs 0.78) and it doubled the lane
    # whenever the two sources sat more than 35 ms apart; the consensus selector picks the single source.
    ms_kick_key = f"muscriptor-{primary_variant}" if primary_variant else None
    if "kick" in kit_candidates and "drumsep_onsets" in kit_candidates["kick"] and ms_kick_key in kit_candidates["kick"]:
        union = _union_events(kit_candidates["kick"]["drumsep_onsets"], kit_candidates["kick"][ms_kick_key])
        alternates["kick@onsets+muscriptor"] = {"kind": "percussive", "events": union,
                                                "grid_agreement": _grid_agreement([e[0] for e in union], grid["beats"])}

    kit_selection = {}
    kit_returns: dict | None = None
    absent_kit: dict[str, str] = {}
    source_overrides: dict[str, str] = {}
    for piece, cands in kit_candidates.items():
        chosen, scores, summary = _choose_kit_source(cands, grid["beats"], piece, prefer=rules.get("kit_primary"))
        wanted, _entry = verdicts.source_override(piece)
        if wanted and wanted in cands:
            chosen = wanted
            scores[chosen]["reason"] = f"owner verdict ({verdict_file})"
            source_overrides[piece] = wanted
            summary.update({"chosen": chosen, "tier": "measured", "reason": scores[chosen]["reason"], "confidence": scores[chosen].get("consensus")})
        kit_selection[piece] = {"chosen": chosen, "scores": scores, **{k: v for k, v in summary.items() if k != "chosen"}}
        if summary.get("absent"):
            # no plausible source with any hits (In Da Club's toms and cymbals: ADTOF hears none, the
            # DrumSep stems hear the kick and the shaker): the lane is absent, the sidecar keeps the rest
            absent_kit[piece] = f"no plausible source: {summary['reason']}"
            for src_name, ev in cands.items():
                if ev:
                    alternates[f"{piece}@{src_name}"] = {"kind": "percussive", "events": ev, "grid_agreement": scores[src_name]["agreement"]}
            continue
        for src_name, ev in cands.items():
            if src_name == chosen:
                parts[piece] = {"kind": "percussive", "source": src_name, "events": ev,
                                "grid_agreement": scores[src_name]["agreement"],
                                "selection_confidence": summary.get("confidence"), "selection_reason": summary["reason"]}
                if summary["tier"] == "prior":
                    parts[piece]["selection_tier"] = "prior"
            else:
                alternates[f"{piece}@{src_name}"] = {"kind": "percussive", "events": ev,
                                                     "grid_agreement": scores[src_name]["agreement"]}

    # ---- grid self-checks (docs/PILOT-REPORT.md section 10). Doubled beats went in build_grid; here
    # the beat phase against the kick-and-snare pulse, then the bar phase by what lands on beat 1.
    # Both run before MuScriptor's lag estimate and the kit lock, which read the grid.
    import numpy as np
    harm = layer("harmony", "harmony")
    kick_t = [e[0] for e in parts.get("kick", {}).get("events", [])]
    snare_t = [e[0] for e in parts.get("snare", {}).get("events", [])]
    crash_t: list = []
    if onsets and onsets["pieces"].get("crash"):
        cr = onsets["pieces"]["crash"]
        thr = float(np.percentile([v for _t, v in cr], 70)) if len(cr) > 10 else 0.0
        crash_t = [t for t, v in cr if v >= thr]
    change_t = [seg[0] for seg in harm["chords_per_beat_merged"][1:]] if harm else []
    section_t = [seg["start"] for seg in struct["sections"][1:]] if struct else []
    correct_beat_phase(grid, duration, kick_t, snare_t)
    vote_bar_phase(grid, duration, kick_t, snare_t, crash_t, change_t, section_t)
    bars = grid["bars"]

    # ---- vocals from MuScriptor on the vocal stem (voice only, guidance 2), gated by the stem's level
    # against the mix: in a bleed passage (clean intro, solo) the vocal stem sits 20 dB or more below
    # the mix and the notes there are the model committing to guitar bleed; while someone sings it sits
    # within a few dB. Basic Pitch on the same stem stays as the alternate, and the mix run's voice
    # class, if it produced anything, as another.
    note_selection = {}
    msv = layer("notes.muscriptor.vocals", "notes_muscriptor_vocals", {"variant": None})
    if msv and msv.get("notes", {}).get("voice"):
        provenance["layers"]["notes.muscriptor.vocals"]["variant"] = msv.get("variant")
        tc = timing_corrections.get(msv.get("variant"), {})
        shift = (tc.get("applied_shift_ms") or 0.0) / 1000.0
        raw = [[round(on + shift, 3), round(off + shift, 3), int(pitch)] for on, off, pitch in msv["notes"]["voice"]]
        n_raw = len(raw)
        raw, n_zero, n_burst = _drop_vocal_glitches(raw)
        glitch_note = f"{n_zero} zero-length and {n_burst} burst notes dropped" if (n_zero or n_burst) else None
        # the gate and the absent rule read the envelope of the stem the run heard (BS-RoFormer's under
        # medium, Demucs's under lean); the Demucs envelope would gate out exactly what the RoFormer stem
        # was chosen for (Amaranth's choir)
        stem_kind = msv.get("stem_kind") or "htdemucs"
        stem_env = "vocals_roformer" if stem_kind == "bsroformer" else "vocals"
        stem_label = "BS-RoFormer" if stem_kind == "bsroformer" else "Demucs"
        gate_note = None
        kept, gated = [], 0
        if envelopes and stem_env in envelopes and "mix" in envelopes:
            ev, em = envelopes[stem_env], envelopes["mix"]
            for on, off, pitch in raw:
                i = min(int(on / env_hop), len(ev) - 1, len(em) - 1)
                if i >= 0 and ev[i] - em[i] >= VOCAL_GATE_DB:
                    kept.append([on, off, pitch])
                else:
                    gated += 1
        else:
            kept = raw
            gate_note = f"not gated: the loudness record has no envelope for the {stem_label} vocal stem (re-run loudness)"
        if "vocals" in parts:
            prev = parts.pop("vocals")
            alternates[f"vocals@{prev['source'].split('@')[0]}-mix"] = {k: v for k, v in prev.items() if k != "source"}
        # a song without a singer: the vocal stem peaks far below the mix, or the gate leaves next to
        # nothing (Vagrant Story: 13 notes on an orchestral piece). The lane is absent then, and the
        # Basic Pitch fallback does not take it over.
        stem_gap = _stem_gap_db(envelopes, stem_env) if envelopes else None
        if (stem_gap is not None and stem_gap >= VOCAL_ABSENT_GAP_DB) or len(kept) < VOCAL_MIN_NOTES:
            absent_kit["vocals"] = (f"{stem_label} vocal stem {stem_gap} dB below the mix" if stem_gap is not None and stem_gap >= VOCAL_ABSENT_GAP_DB
                                    else f"{len(kept)} vocal notes after the bleed gate: no singer")
            note_selection["vocals"] = {"chosen": "none", "stem": stem_kind, "notes": len(kept), "gated_out": gated, "gate_db": VOCAL_GATE_DB,
                                        "glitches_dropped": {"zero_length": n_zero, "burst": n_burst}, "reason": absent_kit["vocals"]}
            parts.pop("vocals", None)
        else:
            parts["vocals"] = {"kind": "pitched", "source": f"muscriptor-{msv.get('variant')}@vocal_stem", "vocal_stem": stem_kind,
                               "stem_envelope": stem_env,
                               "notes": [[a, b, c, 0] for a, b, c in kept], "instruments": ["voice"],
                               "selection_reason": f"MuScriptor on the {stem_label} vocal stem, voice only, guidance {msv.get('cfg_coef')}; "
                                                   + (gate_note or f"{gated} of {len(raw)} notes gated out where the stem sits more than {-VOCAL_GATE_DB:.0f} dB below the mix")
                                                   + (f"; {glitch_note} of {n_raw}" if glitch_note else "")}
            note_selection["vocals"] = {"chosen": "muscriptor_stem", "stem": stem_kind, "notes": len(kept), "gated_out": gated, "gate_db": VOCAL_GATE_DB,
                                        "glitches_dropped": {"zero_length": n_zero, "burst": n_burst}}
            if gate_note:
                note_selection["vocals"]["gate"] = gate_note

    bp = layer("notes.basicpitch", "notes_basicpitch")
    if bp:
        bp = dict(bp, notes={k: v for k, v in bp["notes"].items() if k not in rules["bp_skip"]})
        if rules["vocals_stem"] == "demucs" and "vocals_demucs" in bp["notes"]:
            # the profile uses the Demucs vocal stem as the vocals transcription; RoFormer's, if present,
            # stays selectable under its own name
            roformer = bp["notes"].pop("vocals", None)
            bp["notes"]["vocals"] = bp["notes"].pop("vocals_demucs")
            bp["vocals_from"] = "demucs_stem"
            if roformer is not None:
                alternates["vocals@basicpitch_roformer"] = {"kind": "pitched", "notes": [[a, b, c, round(v, 2)] for a, b, c, v in roformer]}
        elif "vocals" not in bp["notes"] and "vocals_demucs" in bp["notes"]:
            bp["notes"]["vocals"] = bp["notes"].pop("vocals_demucs")
            bp["vocals_from"] = "demucs_stem"
    if bp:
        for part, notes in bp["notes"].items():
            key = part if part != "vocals_demucs" else "vocals"
            alt = {"kind": "pitched", "notes": [[a, b, c, round(v, 2)] for a, b, c, v in notes]}
            alternates[f"{key}@basicpitch_{'demucs' if part == 'vocals_demucs' else 'stem'}"] = alt
            if key not in parts and part != "vocals_demucs" and key not in absent_kit:
                src = "basicpitch@vocals_demucs_stem" if (part == "vocals" and bp.get("vocals_from") == "demucs_stem") else f"basicpitch@{part}_stem"
                parts[key] = {"kind": "pitched", "source": src, "notes": alt["notes"]}
        # Coverage check per pitched lane. MuScriptor is the better transcriber where it plays (clean
        # monophonic bass, named guitars) but on some material it emits nothing for whole passages
        # (Becoming Insane: 34% of the bass-active bars, 2:40-2:59 among them). A lane that goes dark
        # while the stem is audibly playing is worse than Basic Pitch's noisier but continuous one, so
        # MuScriptor keeps a lane only when its holes stay under 15% of the Basic Pitch-active bars.
        # "other" always goes to Basic Pitch on the other stem: MuScriptor's named synths/strings cover a
        # fraction of it. Vocals: MuScriptor's voice recall is 15-30% on every pilot track.
        from .trajectory import cluster_onsets
        for part in ("bass", "guitar", "other", "vocals"):
            if part not in parts or not parts[part]["source"].startswith("muscriptor") or part not in bp["notes"]:
                continue
            if part == "vocals" and parts[part]["source"].endswith("@vocal_stem"):
                continue   # the stem run is the lane by design; Basic Pitch's active bars include its bleed
            ms_notes = parts[part]["notes"]
            bp_notes = bp["notes"][part]
            def count_in(notes, bar):
                return sum(1 for n in notes if bar["start"] <= n[0] < bar["end"])
            bp_active = [b for b in bars if count_in(bp_notes, b) >= 3]
            holes = [b for b in bp_active if count_in(ms_notes, b) == 0]
            hole_frac = len(holes) / len(bp_active) if bp_active else 0.0
            ms_att = len(cluster_onsets([n[0] for n in ms_notes]))
            bp_att = len(cluster_onsets([n[0] for n in bp_notes]))
            reason = None
            if part == "vocals" and bp_att and ms_att < 0.34 * bp_att:
                reason = f"MuScriptor voice attacks {ms_att} < 34% of Basic Pitch's {bp_att} on the vocal stem"
            elif part == "other":
                reason = "MuScriptor names synths/strings only; Basic Pitch on the other stem covers the lane"
            elif hole_frac > 0.15:
                reason = f"MuScriptor dark in {len(holes)} of {len(bp_active)} Basic Pitch-active bars ({hole_frac:.0%})"
            note_selection[part] = {"muscriptor_holes": len(holes), "basicpitch_active_bars": len(bp_active),
                                    "hole_fraction": round(hole_frac, 3), "chosen": "basicpitch" if reason else "muscriptor",
                                    "reason": reason or f"MuScriptor holes {hole_frac:.0%} <= 15%"}
            if reason:
                demoted = parts[part]
                alternates[f"{part}@{demoted['source'].split('@')[0]}"] = {k: v for k, v in demoted.items() if k != "source"}
                stem_key = f"{part}@basicpitch_stem"
                parts[part] = {"kind": "pitched",
                               "source": "basicpitch@vocals_demucs_stem" if (part == "vocals" and bp.get("vocals_from") == "demucs_stem") else f"basicpitch@{part}_stem",
                               "notes": alternates[stem_key]["notes"],
                               "selection_reason": reason}
                alternates.pop(stem_key, None)

    # The checker (medium profile): ADTOF on the mix against each MuScriptor kit lane, in 4-bar windows
    # (a section is too coarse: Becoming Insane's hallucinated hats at 3:05 sit inside a chorus that
    # has real hats elsewhere). A window where one hears a part and the other hears nothing is a
    # doubt; the lane keeps its tier (the owner's review put MuScriptor first) but a consumer can see
    # where to hedge.
    # ---- vocals fill-in from Basic Pitch where the stem run is dark at sung level (see _fill_vocal_gaps)
    vp = parts.get("vocals")
    if vp and vp["source"].endswith("@vocal_stem") and bp and bp["notes"].get("vocals") and bars and envelopes:
        filled = _fill_vocal_gaps(vp, bp["notes"]["vocals"], bars, envelopes, env_hop)
        if filled:
            vp["fill_in"] = filled
            note_selection["vocals"]["fill_in"] = filled
            if filled["notes"]:
                vp["selection_reason"] += (f"; {filled['notes']} Basic Pitch notes spliced into {filled['bars']} bars where the lane was dark "
                                           f"with the stem within {VOCAL_FILL_REF_DB:.0f} dB of the song's sung level ({filled['sung_level_db']} dB)")

    # The drums stem's own transients, per band, are the third vote that settles a doubt: a lane dark
    # where the checker hears a regular part and the piece's band is busy gets the checker's hits
    # spliced in (Becoming Insane's intro: 40 s of four-on-the-floor MuScriptor did not hear); a lane
    # that plays where the checker and the band are both silent loses those hits (a hallucination).
    # Transients a lane sharing the band already accounts for (snare for toms, hi-hat for cymbals) do
    # not count. What neither rule settles stays a doubt.
    if rules.get("kit_primary") and bars:
        from .selection import pair_f1
        gridded = [b for b in bars if b["has_grid"] and not b["pickup"]]
        windows = [(gridded[i]["start"], gridded[min(i + 3, len(gridded) - 1)]["end"], gridded[i]["i"], gridded[min(i + 3, len(gridded) - 1)]["i"])
                   for i in range(0, len(gridded), 4)]
        band_onsets = {name: sorted(e[0] for e in d["onsets"]) for name, d in ((loud or {}).get("drum_bands") or {}).items()}

        def stem_state(piece, w0, w1):
            src = band_onsets.get(PIECE_BAND[piece]) if band_onsets else drum_transients
            ts = [t for t in src if w0 <= t < w1]
            others = sorted(e[0] for q in BAND_PARTNERS.get(piece, ()) if q in parts for e in parts[q]["events"] if w0 <= e[0] < w1)
            if others:
                ts = [t for t in ts if not _near_sorted(others, t, 0.05)]
            return len(ts)

        for piece in KIT_PIECES:
            part = parts.get(piece)
            cands = kit_candidates.get(piece, {})
            if not part or not part["source"].startswith(rules["kit_primary"]) or "adtof_mix" not in cands:
                continue
            mine = [e[0] for e in part["events"]]
            theirs_ev = cands["adtof_mix"]
            theirs = [e[0] for e in theirs_ev]
            # the model-free yardstick for both: the piece's band transients (Get Lucky: the lane's kick
            # agrees with the low band at 0.74, ADTOF on the mix at 0.24, so their mutual 0.17 says
            # nothing against the lane)
            band = band_onsets.get(PIECE_BAND[piece]) or drum_transients
            part["band_agreement"] = pair_f1(mine, band) if band else None
            rows, doubts, spliced, removed = [], [], [], []
            events = list(part["events"])
            for w0, w1, b0, b1 in windows:
                a = [t for t in mine if w0 <= t < w1]
                b = [t for t in theirs if w0 <= t < w1]
                n_tr = stem_state(piece, w0, w1)
                row = {"start": round(w0, 3), "end": round(w1, 3), "bars": [b0, b1], "lane": len(a), "adtof_mix": len(b),
                       "f1": pair_f1(a, b) if a and b else 0.0, "stem_transients": n_tr, "band": PIECE_BAND[piece]}
                rows.append(row)
                stem_busy = n_tr >= 8
                stem_quiet = n_tr < 4
                if len(b) >= 8 and len(a) <= 1:
                    # splice-in only for kick, snare and hi-hat: with band evidence the toms and cymbals
                    # splices still lost against the tabs (One toms 0.90 -> 0.74, cymbals 0.51 -> 0.49;
                    # Amaranth cymbals 0.24 -> 0.22), because ADTOF's toms and cymbals are poor and the
                    # mid and high bands carry more than those pieces. Removal and doubts use every band.
                    if stem_busy and piece in SPLICE_IN_PIECES:
                        add = [e for e in theirs_ev if w0 <= e[0] < w1]
                        events = [e for e in events if not (w0 <= e[0] < w1)] + add
                        row["resolved"] = "spliced in from the checker: the stem is busy here"
                        spliced.append({"start": row["start"], "end": row["end"], "bars": [b0, b1], "source": "adtof_mix", "hits": len(add)})
                    else:
                        row["doubt"] = "the checker hears a part the lane does not"
                        doubts.append(row)
                elif len(a) >= 8 and len(b) <= 1:
                    if stem_quiet:
                        events = [e for e in events if not (w0 <= e[0] < w1)]
                        row["resolved"] = "removed: the checker and the stem are silent here"
                        removed.append({"start": row["start"], "end": row["end"], "bars": [b0, b1], "hits": len(a)})
                    else:
                        row["doubt"] = "the lane plays and the checker hears nothing"
                        doubts.append(row)
            if spliced or removed:
                part["events"] = sorted(events, key=lambda e: e[0])
                part["splices"] = [{"section": f"bars {s['bars'][0] + 1}-{s['bars'][1] + 1}", **{k: v for k, v in s.items() if k != "bars"}} for s in spliced]
            part["checker"] = {"source": "adtof_mix", "agreement": pair_f1(mine, theirs), "window_bars": 4,
                               "lane_band_agreement": part["band_agreement"], "checker_band_agreement": pair_f1(theirs, band) if band else None,
                               "stem_evidence": f"{PIECE_BAND[piece]}-band transients of the drums stem" + (f", less those the {' / '.join(BAND_PARTNERS[piece])} lane accounts for" if BAND_PARTNERS[piece] else ""),
                               "doubts": doubts, "spliced_in": spliced, "removed": removed, "windows": rows}
        # ... and what the windows do not reach: the kit back from a rest before the lanes are (Move Along's fill
        # into its last chorus)
        kit_returns = _late_returns(parts, kit_candidates, band_onsets, drum_transients, envelopes, env_hop, rules["kit_primary"])

    # ---- kit hit strength: the piece's band onset-strength envelope of the drums stem at each hit,
    # 99th percentile = 1 (MuScriptor outputs no velocity; a show wants the backbeat crack and the
    # ghost note apart, not just the bar's level)
    bands_npy = (loud or {}).get("drum_bands_npy")
    bands_fps = (loud or {}).get("drum_bands_fps")
    if bands_npy and bands_fps and os.path.exists(bands_npy):
        import numpy as np
        B = load_npy(bands_npy)
        order = loud["drum_bands_order"]
        for piece in KIT_PIECES:
            part = parts.get(piece)
            if not part:
                continue
            env = B[order.index(PIECE_BAND[piece])]
            top = float(np.percentile(env, 99)) + 1e-9
            strengths = []
            for t, _v in part["events"]:
                i = int(round(t * bands_fps))
                lo_i, hi_i = max(0, i - 2), min(len(env), i + 4)
                sv = float(env[lo_i:hi_i].max()) / top if hi_i > lo_i else 0.0
                strengths.append([t, round(min(1.0, max(0.02, sv)), 3)])
            part["events"] = strengths
            part["velocity_measured"] = True
            part["velocity_source"] = f"drums stem onset strength, {PIECE_BAND[piece]} band, max over -12..+23 ms, 99th percentile = 1"

    # Owner's whole-song source verdicts on pitched lanes (the kit pieces took theirs above): swap in
    # the named alternate and keep the automatic choice selectable.
    for lane in PITCHED_LANES:
        wanted, _entry = verdicts.source_override(lane)
        if not wanted or lane not in parts:
            continue
        key = f"{lane}@{wanted}"
        if key not in alternates:
            continue
        prev = parts[lane]
        alternates[f"{lane}@{prev['source'].split('@')[0]}"] = {k: v for k, v in prev.items() if k != "source"}
        chosen = alternates.pop(key)
        parts[lane] = dict(chosen, source=wanted, selection_reason=f"owner verdict ({verdict_file})")
        note_selection.setdefault(lane, {})["chosen"] = wanted
        note_selection[lane]["reason"] = f"owner verdict ({verdict_file})"
        source_overrides[lane] = wanted

    # ---- lock the grid onto the kit (kick and snare as chosen above; not the hats: MuScriptor's hat
    # timing sits tens of ms off its own kicks and pulled Amaranth's grid 49 ms late), then re-snap
    kit_times = drum_transients or [e[0] for p in ("kick", "snare") if p in parts for e in parts[p]["events"]]
    refine_grid_phase(grid, kit_times)
    bars = grid["bars"]
    if sections and bars:
        import numpy as np
        starts = np.array([b["start"] for b in bars])
        for coll in (phrases, sections):
            for sec in coll:
                bs = int(np.argmin(np.abs(starts - sec["start"])))
                be = max(bs, int(np.argmin(np.abs(starts - sec["end"]))) - 1)
                sec["bar_start"], sec["bar_end"] = bs, be

    # an alternate that is the primary lane's own note list (a relabelled stem) is not an alternative
    for key in [k for k, v in alternates.items()
                if k.split("@")[0] in parts and v.get("notes") is not None and v.get("notes") is parts[k.split("@")[0]].get("notes")]:
        alternates.pop(key, None)

    # Owner's per-section source verdicts: splice the named alternate into the lane for that section.
    splices = apply_section_sources(parts, alternates, sections, verdicts) if verdicts else {}

    # ---- loudness / envelopes (loaded before the vocals lane, which gates on them)

    # ---- the singer's voice: a woman's or a man's (stages/voice.py)
    vox = layer("voice", "voice")

    # ---- character
    char = layer("character", "character")
    novelty, novelty_starts = None, None
    if char and char.get("bar_novelty"):
        novelty = char["bar_novelty"]
        novelty_starts = grid["downbeats"][:-1]
        if char.get("sections") and sections:
            rel = _relative_section_tags(char)
            # character is measured per SongFormer segment (= phrase); a section carries its first phrase's
            for s in phrases + sections:
                m = next((c for c in char["sections"] if abs(c["start"] - s["start"]) < 0.5), None)
                if m:
                    s["identity"] = m["identity"]
                    s["tags"] = m["top"]
                    if rel is not None:
                        s["tags_relative"] = rel[char["sections"].index(m)]

    # ---- harmony (loaded above, for the bar-phase vote)

    _flag_weak_stems(parts, envelopes)
    # A weak stem is bleed, not a part: its events are not evidence that the instrument is playing.
    # Such lanes are absent from the map (the sidecar keeps them) so kit_active, densities and moments
    # are computed from parts that exist (Someone Like You: no drums at all, yet the DrumSep stems
    # "found" 3800 hits).
    drums_gap = None
    if envelopes and "drums" in envelopes and "mix" in envelopes:
        import numpy as np
        drums_gap = round(float(np.percentile(envelopes["mix"], 99) - np.percentile(envelopes["drums"], 99)), 1)
    kit_absent = drums_gap is not None and drums_gap > 30.0
    absent = dict(absent_kit)
    for name in list(parts):
        part = parts[name]
        weak = part.get("weak_stem") or (kit_absent and name in KIT_PIECES)
        if weak:
            reason = (f"drums stem {drums_gap} dB below the mix: no kit on this track" if kit_absent and name in KIT_PIECES
                      else f"stem {part.get('stem_below_mix_db')} dB below the mix: bleed, not a part")
            alternates[f"{name}@{part['source']}(bleed)"] = {k: v for k, v in part.items() if k != "source"}
            absent[name] = reason
            del parts[name]

    trajectory = compute_trajectory(grid, parts, envelopes, env_hop,
                                    loud["momentary_lufs"] if loud else None, loud["hop_s"] if loud else 0.1,
                                    novelty, novelty_starts)
    # spans where there is a pulse but no kit (One's clean intro 0:21-0:55): the owner would not light
    # these to a beat, so the map says so explicitly instead of leaving it to the consumer
    grid["no_kit_spans"] = _no_kit_spans(trajectory, grid)
    grid["kit_absent"] = kit_absent
    for tb in trajectory:
        bars[tb["i"]]["kit_active"] = tb.get("kit_active", False)
    moments = derive_moments(trajectory, grid)

    # ---- the sub lane (schema 1.1): the mix's sub band, its onsets with how long each rings. Added after the
    # trajectory and the moments, which it leaves as they were: it is a measurement for the reading (a boom is a sub
    # onset outside the kick's pattern that rings a bar), not a part the kit's densities or the moments count
    sub = (loud or {}).get("sub_band")
    if sub and sub.get("onsets"):
        parts["sub"] = {
            "kind": "percussive", "source": "sub_band@mix", "tier": "measured", "band_hz": sub["band_hz"],
            "events": [[o[0], o[1]] for o in sub["onsets"]], "ring_s": [o[2] for o in sub["onsets"]],
            "selection_reason": f"the mix band-passed {sub['band_hz'][0]:g}-{sub['band_hz'][1]:g} Hz: an onset where its level rises "
                                f"{sub['rise_db']:g} dB within 60 ms, velocity its peak against the song's loudest sub moments, "
                                f"ring_s how long it stays within {sub['ring_db']:g} dB of that peak",
        }
    for m in moments:
        if sections:
            sec = next((s for s in sections if s["start"] <= m["time"] < s["end"]), None)
            m["section"] = sec["label"] if sec else None

    # ---- v1 lanes: one source, a tier, notes as [on, off, midi, vel]; MuScriptor's per-note
    # instrument index goes to the sidecar (it has no velocity; 1.0 stands in)
    note_instruments = {}
    for name, part in parts.items():
        stem_vocals = name == "vocals" and part.get("source", "").endswith("@vocal_stem")
        part.pop("stem_envelope", None)
        part["tier"] = "prior" if ((name in PRIOR_LANES and not stem_vocals) or part.pop("selection_tier", None) == "prior") else "measured"
        if part.get("kind") == "pitched" and part.get("instruments"):
            inst_names = part.pop("instruments")
            note_instruments[name] = {"instruments": inst_names, "index": [n[3] for n in part["notes"]]}
            part["notes"] = [[a, b, c, 1.0] for a, b, c, _i in part["notes"]]
            part["velocity_measured"] = False
            part["instruments"] = {inst_names[i]: cnt for i, cnt in
                                   sorted(((i, note_instruments[name]["index"].count(i)) for i in range(len(inst_names))), key=lambda x: -x[1]) if cnt}
        summary = verdicts.summary(name, sections) if verdicts else None
        if summary:
            part["verdicts"] = summary
        part.pop("weak_stem", None)

    verdict_summary = None
    if verdicts:
        lanes = {}
        for lane in list(parts) + ["grid", "structure", "harmony", "moments"] + list(absent):
            s = verdicts.summary(lane, sections)
            if s:
                lanes[lane] = s
        verdict_summary = {"file": verdict_file, "lanes": lanes, "source_overrides": source_overrides, "splices": splices}
        if verdicts.summary("structure", sections):
            pass

    provenance.update({
        "kit_source_selection": kit_selection,
        **({"kit_returns": kit_returns} if kit_returns else {}),
        "note_source_selection": note_selection,
        "absent_parts": absent,
        "muscriptor": {"primary_variant": primary_variant, "timing_corrections": timing_corrections,
                       "instruments": instruments_seen},
        "verdicts": verdict_summary,
    })

    structure = {"sections": sections, "phrases": phrases, "source": "songformer" if struct else None,
                 "label_set": struct["label_set"] if struct else [],
                 "note": "phrases = SongFormer's raw segments; sections = consecutive same-label phrases merged"}
    if verdicts and verdicts.summary("structure", sections):
        structure["verdicts"] = verdicts.summary("structure", sections)

    eval_grid = {k: grid.pop(k) for k in ("beats_raw", "downbeats_raw", "downbeat_probability", "beats_unrefined") if k in grid}

    song_map = {
        "schema_version": SCHEMA_VERSION,
        "track": {"slug": ctx.slug, "title": ctx.title, "duration_s": round(duration, 3), "sample_rate": prep["sample_rate"],
                  "source_sha256": prep["source_sha256"], "source_file": ctx.audio_path.name,
                  "analysis_profile": profile, "generator": f"refract-analysis {__version__}"},
        "tiers": _tiers(parts),
        "provenance": provenance,
        "grid": grid,
        "structure": structure,
        "parts": parts,
        "trajectory": trajectory,
        "moments": moments,
        "envelopes": {"hop_s": env_hop, "db": envelopes} if envelopes else None,
        "loudness": {"integrated_lufs": loud["integrated_lufs"], "hop_s": loud["hop_s"], "momentary_lufs": loud["momentary_lufs"]} if loud else None,
        "harmony": {"key": harm["key"], "chords": harm["chords_per_beat_merged"], "method": "baseline chroma templates"} if harm else None,
        "character": {"song_tags": char["song_tags"]} if char else None,
        "voice": {"female": vox["female"], "windows": vox["windows"]} if vox and vox.get("female") is not None else None,
    }
    eval_sidecar = {
        "schema_version": EVAL_SCHEMA_VERSION,
        "_about": "Evaluation material for the viewer: every candidate the assembler did not pick, the other "
                  "MuScriptor sizes, the raw downbeats, the per-section similarity vectors. Nothing that "
                  "consumes the song map reads this file.",
        "slug": ctx.slug,
        "analysis_profile": profile,
        "source_sha256": prep["source_sha256"],
        "generated_at": provenance["generated_at"],
        "alternates": alternates,
        "grid": eval_grid,
        "note_instruments": note_instruments,
        "character_sections": char["sections"] if char else [],
        "drums_stem_below_mix_db": drums_gap,
    }
    return song_map, eval_sidecar


def _write_toplevel_json(path: Path, obj: dict) -> None:
    """Compact but line-broken at the top level so the file is diffable per layer."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write("{\n")
        keys = list(obj)
        for i, k in enumerate(keys):
            f.write(json.dumps(k) + ": " + json.dumps(obj[k], separators=(",", ":"), ensure_ascii=False))
            f.write(",\n" if i < len(keys) - 1 else "\n")
        f.write("}\n")


def map_path(ctx: TrackContext, out: Path | None = None) -> Path:
    return Path(out) if out else MAPS_DIR / f"{ctx.slug}.json"


def eval_path(ctx: TrackContext, out: Path | None = None) -> Path:
    p = map_path(ctx, out)
    return p.with_name(p.stem + ".eval.json")


def write_map(ctx: TrackContext, song_map: dict, out: Path | None = None) -> Path:
    p = map_path(ctx, out)
    _write_toplevel_json(p, song_map)
    return p


def write_eval(ctx: TrackContext, sidecar: dict, out: Path | None = None) -> Path:
    p = eval_path(ctx, out)
    _write_toplevel_json(p, sidecar)
    return p
