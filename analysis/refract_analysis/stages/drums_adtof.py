"""ADTOF Frame_RNN (Zehren et al.) via the PyTorch port; 5 classes: kick 35, snare 38, toms 47, hihat 42, cymbals 49.
Run on the separated drums stem (primary) and on the full mix (for comparison)."""
from __future__ import annotations

import numpy as np

from ..reads import verified_copy

MODEL = {"name": "ADTOF Frame_RNN (xavriley/ADTOF-pytorch port, bundled weights)",
         "classes": {"35": "kick", "38": "snare", "47": "toms", "42": "hihat", "49": "cymbals"}}
NAMES = {35: "kick", 38: "snare", 47: "toms", 42: "hihat", 49: "cymbals"}


def _load_model(device: str):
    from adtof_pytorch import calculate_n_bins, create_frame_rnn_model, get_default_weights_path, load_pytorch_weights
    model = create_frame_rnn_model(calculate_n_bins())
    model.eval()
    weights = get_default_weights_path()
    if weights:
        with verified_copy(weights) as copy:   # the weights sit in the venv, on the O: drive
            model = load_pytorch_weights(model, str(copy), strict=False)
    return model.to(device)


def _transcribe(path, device: str, fps: int = 100) -> dict:
    import torch
    from adtof_pytorch import load_audio_for_model, PeakPicker, LABELS_5, FRAME_RNN_THRESHOLDS
    from .. import models
    model = models.get(f"adtof:frame_rnn:{device}", lambda: _load_model(device))
    with verified_copy(path) as copy:
        x = load_audio_for_model(str(copy)).to(device)
    with torch.no_grad():
        act = model(x).cpu().numpy()  # [1, T, 5]
    act = np.asarray(act)[0]
    picked = PeakPicker(thresholds=FRAME_RNN_THRESHOLDS, fps=fps).pick(act[None], labels=LABELS_5)[0]
    parts = {}
    for i, lab in enumerate(LABELS_5):
        times = picked.get(lab, [])
        ev = []
        for t in times:
            fi = int(np.clip(round(t * fps), 0, len(act) - 1))
            vel = float(act[max(0, fi - 1): fi + 2, i].max())
            ev.append([round(float(t), 3), round(vel, 3)])
        parts[NAMES[lab]] = ev
    return parts


def run(ctx, device: str) -> dict:
    from adtof_pytorch import FRAME_RNN_THRESHOLDS
    out = {"fps": 100, "thresholds": list(map(float, FRAME_RNN_THRESHOLDS))}
    import os
    drums = ctx.stem("htdemucs_ft", "drums")
    mix_only = os.environ.get("REFRACT_ADTOF_MIX_ONLY") == "1"
    if drums.exists() and not mix_only:
        out["on_drums_stem"] = _transcribe(drums, device)
    out["on_mix"] = _transcribe(ctx.mix_wav, device)
    out["mix_only"] = mix_only
    return out


def is_stale(ctx, data: dict) -> bool:
    """Stale when this run wants the stem pass (not mix-only) and the record lacks it."""
    import os
    if os.environ.get("REFRACT_ADTOF_MIX_ONLY") == "1":
        return False
    return "on_drums_stem" not in data and ctx.stem("htdemucs_ft", "drums").exists()
