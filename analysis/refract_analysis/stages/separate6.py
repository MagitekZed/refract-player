from __future__ import annotations
from ._separator import separate_with

MODEL = {"name": "htdemucs_6s (Demucs v4, 6 stems) via audio-separator", "file": "htdemucs_6s.yaml"}


def run(ctx, device: str) -> dict:
    return separate_with(ctx, device, "htdemucs_6s.yaml", "htdemucs_6s", ctx.mix_wav,
                         keep={"guitar": "guitar", "piano": "piano", "other": "other6",
                               "vocals": "vocals6", "drums": "drums6", "bass": "bass6"})
