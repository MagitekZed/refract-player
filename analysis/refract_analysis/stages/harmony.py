"""Baseline harmony: global key (Krumhansl-Schmuckler on chroma) and per-beat major/minor triad
templates on the bass+other stems. Deliberately simple; a chord model is a later question."""
from __future__ import annotations

import numpy as np

MODEL = {"name": "librosa CQT chroma + Krumhansl key profiles + triad templates (baseline)", "package": "librosa"}

NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
MAJOR = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
MINOR = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])


def run(ctx, device: str) -> dict:
    import librosa
    from ..audio import load_mono
    from ..reads import read_json

    beats_json = ctx.stage_json("beats")
    beats = []
    if beats_json.exists():
        d = read_json(beats_json)
        if d.get("status") == "ok":
            beats = d["data"]["beats"]

    srcs = [ctx.stem("htdemucs_ft", "other"), ctx.stem("htdemucs_ft", "bass")]
    srcs = [p for p in srcs if p.exists()] or [ctx.mix_wav]
    y = None
    for p in srcs:
        yy, sr = load_mono(p, sr=22050)
        if y is None:
            y = yy
        else:
            n = min(len(y), len(yy))
            y = y[:n] + yy[:n]
    hop = 512
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr, hop_length=hop, bins_per_octave=36)
    times = librosa.frames_to_time(np.arange(chroma.shape[1]), sr=sr, hop_length=hop)

    prof = chroma.mean(axis=1)
    scores = []
    for i in range(12):
        scores.append(("major", NOTE_NAMES[i], float(np.corrcoef(np.roll(MAJOR, i), prof)[0, 1])))
        scores.append(("minor", NOTE_NAMES[i], float(np.corrcoef(np.roll(MINOR, i), prof)[0, 1])))
    scores.sort(key=lambda s: -s[2])
    key = {"tonic": scores[0][1], "mode": scores[0][0], "score": round(scores[0][2], 3),
           "runner_up": f"{scores[1][1]} {scores[1][0]}", "runner_up_score": round(scores[1][2], 3)}

    names, rows = [], []
    for i in range(12):
        maj = np.zeros(12); maj[[i, (i + 4) % 12, (i + 7) % 12]] = 1
        mnr = np.zeros(12); mnr[[i, (i + 3) % 12, (i + 7) % 12]] = 1
        names.append(NOTE_NAMES[i]); rows.append(maj / np.linalg.norm(maj))
        names.append(NOTE_NAMES[i] + "m"); rows.append(mnr / np.linalg.norm(mnr))
    T = np.stack(rows)

    chords = []
    if len(beats) >= 2:
        edges = list(beats) + [float(times[-1])]
        for a, b in zip(edges[:-1], edges[1:]):
            sel = (times >= a) & (times < b)
            if not sel.any():
                continue
            v = chroma[:, sel].mean(axis=1)
            if v.sum() < 1e-6:
                chords.append([round(a, 3), round(b, 3), "N", 0.0])
                continue
            v = v / (np.linalg.norm(v) + 1e-9)
            sims = T @ v
            k = int(np.argmax(sims))
            chords.append([round(a, 3), round(b, 3), names[k], round(float(sims[k]), 3)])
    merged = []
    for c in chords:
        if merged and merged[-1][2] == c[2]:
            merged[-1][1] = c[1]
            merged[-1][3] = max(merged[-1][3], c[3])
        else:
            merged.append(list(c))
    return {"key": key, "chords_per_beat_merged": merged, "sources": [str(p) for p in srcs]}


def is_stale(ctx, data: dict) -> bool:
    srcs = data.get("sources") or []
    stems_now = ctx.stem("htdemucs_ft", "other").exists() or ctx.stem("htdemucs_ft", "bass").exists()
    ran_on_mix_only = all(str(ctx.mix_wav) == p for p in srcs)
    return stems_now and ran_on_mix_only
