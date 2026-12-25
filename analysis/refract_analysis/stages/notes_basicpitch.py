"""Basic Pitch (Spotify, ICASSP 2022) on separated stems: the easy baseline for pitched parts.
Runs through the ONNX model (no TensorFlow)."""
from __future__ import annotations

MODEL = {"name": "Basic Pitch 0.4 (ONNX runtime)", "package": "basic-pitch"}

TARGETS = [("htdemucs_ft", "bass", "bass"), ("bsroformer", "vocals", "vocals"), ("htdemucs_ft", "vocals", "vocals_demucs"),
           ("htdemucs_ft", "other", "other"), ("htdemucs_6s", "guitar", "guitar"), ("htdemucs_6s", "piano", "piano")]


def run(ctx, device: str) -> dict:
    from basic_pitch import ICASSP_2022_MODEL_PATH
    from basic_pitch.inference import Model, predict

    import os
    skip = {x.strip() for x in os.environ.get("REFRACT_BP_SKIP", "").split(",") if x.strip()}
    from .. import models
    from ..reads import verified_copy

    def load():
        with verified_copy(ICASSP_2022_MODEL_PATH) as copy:   # the ONNX model sits in the venv, on the O: drive
            return Model(copy)
    model = models.get("basic-pitch:icassp2022", load)
    out, ran = {}, []
    for group, stem, part in TARGETS:
        p = ctx.stem(group, stem)
        if not p.exists() or part in skip:
            continue
        kwargs = dict(onset_threshold=0.5, frame_threshold=0.3, minimum_note_length=80.0)
        if part == "bass":
            kwargs.update(maximum_frequency=500.0)
        with verified_copy(p) as copy:
            _, _, note_events = predict(str(copy), model, **kwargs)
        notes = sorted([[round(float(s), 3), round(float(e), 3), int(pitch), round(float(amp), 3)]
                        for s, e, pitch, amp, _bends in note_events])
        out[part] = notes
        ran.append(f"{group}/{stem}")
    return {"model_path": str(ICASSP_2022_MODEL_PATH), "ran_on": ran, "skipped": sorted(skip),
            "counts": {k: len(v) for k, v in out.items()}, "notes": out}


def is_stale(ctx, data: dict) -> bool:
    import os
    ran = set(data.get("ran_on") or [])
    skip = {x.strip() for x in os.environ.get("REFRACT_BP_SKIP", "").split(",") if x.strip()} | set(data.get("skipped") or [])
    return any(ctx.stem(g, st).exists() and f"{g}/{st}" not in ran and part not in skip for g, st, part in TARGETS)
