from __future__ import annotations
from ._separator import separate_with

MODEL = {"name": "MDX23C DrumSep (aufr33/jarredou, 6 kit stems) via audio-separator",
         "file": "MDX23C-DrumSep-aufr33-jarredou.ckpt"}


def run(ctx, device: str) -> dict:
    drums = ctx.stem("htdemucs_ft", "drums")
    if not drums.exists():
        raise FileNotFoundError("drums stem missing; run separate4 first")
    # keep=None: accept whatever piece labels the model emits (kick/snare/toms/hh/ride/crash)
    return separate_with(ctx, device, "MDX23C-DrumSep-aufr33-jarredou.ckpt", "drumsep", drums, keep=None)
