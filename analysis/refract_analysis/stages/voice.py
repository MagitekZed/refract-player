"""The singer's voice: a woman's or a man's (2026-11-16; the owner: "if we can use something quick to determine the
singer's gender, we could use that to basically decide if we want to swap the hair on the singer ... if we get it
wrong on hairstyle sometimes... that's fine, men and women can have short and long hair, just a nice touch").

From the voice's colour: the Demucs vocal stem's MFCCs (20, at 24 kHz) over the voiced frames (the louder 60 %) of the
six 10 s windows where the vocal notes (notes_muscriptor_vocals, gated as the assembler gates the vocals lane: glitch
bursts dropped, and a note where the stem sits more than 20 dB under the mix is bleed) sing the most, their means and spreads, scored by a
logistic regression trained on the owner's library (scripts/train_voice.py; the weights in voice_model.json). Measured
2026-11-16 on the 45 songs with one lead voice, each scored by a model trained on the other 44: 44 right (Air's
breathy Once Upon a Time read as a man's). Tried and dropped: MuQ-MuLan's zero-shot "male vocals" against "female
vocals" (27 of 45 right on the stem, 32 on the mix), a probe on its embeddings (29 to 32), the sung pitch alone (31:
the rock singers belting at C5 sit over Adele). Each window is scored too, so a duet shows as windows both ways
(Phantom of the Opera's: 0.99, 0.14, 0.10, 0.70, 0.07, 0.36). About a second a track, on the CPU."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

import numpy as np

WEIGHTS = Path(__file__).resolve().parents[1] / "voice_model.json"
SR, WIN, K, N_MFCC, STEP, LEAST = 24000, 10.0, 6, 20, 2.5, 2.0


def _weights_id() -> str | None:
    try:
        return hashlib.sha256(WEIGHTS.read_bytes()).hexdigest()[:12]
    except OSError:
        return None


MODEL = {"name": "voice colour: the vocal stem's MFCCs, logistic regression", "weights": _weights_id()}
VERSION = 1


def windows(notes, dur: float, k: int = K, w: float = WIN) -> list[float]:
    """The starts of up to `k` windows of `w` seconds, apart, where the notes sing the most (LEAST seconds at the least)."""
    if not notes:
        return []
    starts = np.arange(0, max(0.0, dur - w) + 1e-9, STEP)
    cov = []
    for s in starts:
        e = s + w
        cov.append(sum(max(0.0, min(e, n[1]) - max(s, n[0])) for n in notes if n[1] > s and n[0] < e))
    picked: list[float] = []
    for i in np.argsort(-np.array(cov)):
        if cov[i] < LEAST:
            break
        if all(abs(starts[i] - p) >= w for p in picked):
            picked.append(float(starts[i]))
        if len(picked) == k:
            break
    return sorted(picked)


def _colour(x: np.ndarray, sr: int) -> np.ndarray:
    import librosa
    mf = librosa.feature.mfcc(y=x, sr=sr, n_mfcc=N_MFCC)
    rms = librosa.feature.rms(y=x)[0][: mf.shape[1]]
    mf = mf[:, rms > np.percentile(rms, 40)]
    return np.concatenate([mf.mean(axis=1), mf.std(axis=1)])


def features(y: np.ndarray, sr: int, starts: list[float], w: float = WIN) -> tuple[np.ndarray, list[np.ndarray]]:
    """The song's feature vector (the windows together) and each window's."""
    segs = [y[int(s * sr): int((s + w) * sr)] for s in starts]
    return _colour(np.concatenate(segs), sr), [_colour(s, sr) for s in segs]


def score(x: np.ndarray, model: dict) -> float:
    z = (x - np.array(model["mean"])) / np.array(model["scale"])
    return float(1 / (1 + np.exp(-(z @ np.array(model["coef"]) + model["intercept"]))))


def sung(ctx, read_json) -> list:
    """The vocal notes as the map's vocals lane keeps them (songmap.py): glitches dropped, bleed gated out."""
    from ..songmap import VOCAL_GATE_DB, _drop_vocal_glitches
    rec = read_json(ctx.stage_json("notes_muscriptor_vocals")) if ctx.stage_json("notes_muscriptor_vocals").exists() else {}
    raw = (rec.get("data") or {}).get("notes", {}).get("voice", []) if rec.get("status") == "ok" else []
    notes, _, _ = _drop_vocal_glitches([[on, off, p] for on, off, p in raw])
    loud = read_json(ctx.stage_json("loudness")) if ctx.stage_json("loudness").exists() else {}
    data = loud.get("data") or {}
    env, hop = data.get("envelopes_db") or {}, data.get("hop_s") or 0.1
    if loud.get("status") != "ok" or "vocals" not in env or "mix" not in env:
        return notes
    ev, em = env["vocals"], env["mix"]
    keep = []
    for n in notes:
        i = min(int(n[0] / hop), len(ev) - 1, len(em) - 1)
        if i >= 0 and ev[i] - em[i] >= VOCAL_GATE_DB:
            keep.append(n)
    return keep


def run(ctx, device: str) -> dict:
    from ..audio import load_mono
    from ..reads import read_json

    stem = ctx.stem("htdemucs_ft", "vocals")
    if not stem.exists():
        raise FileNotFoundError("vocal stem missing; run separate4 first")
    notes = sung(ctx, read_json)
    model = json.loads(WEIGHTS.read_text(encoding="utf-8"))
    y, sr = load_mono(stem, sr=SR)
    ws = windows(notes, len(y) / sr)
    if not ws:
        return {"female": None, "windows": [], "why": "no window where the voice sings two seconds and more"}
    x, per = features(y, sr, ws)
    return {"female": round(score(x, model), 3), "windows": [{"start": s, "female": round(score(p, model), 3)} for s, p in zip(ws, per)],
            "weights": MODEL["weights"]}
