from __future__ import annotations
from ._separator import separate_with

MODEL = {"name": "htdemucs_ft (Demucs v4 fine-tuned, 4 stems) via audio-separator", "file": "htdemucs_ft.yaml"}


def run(ctx, device: str) -> dict:
    return separate_with(ctx, device, "htdemucs_ft.yaml", "htdemucs_ft", ctx.mix_wav,
                         keep={"vocals": "vocals", "drums": "drums", "bass": "bass", "other": "other"})
