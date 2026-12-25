from __future__ import annotations
from ._separator import separate_with

MODEL = {"name": "BS-RoFormer Viperx 1297 (vocals/instrumental) via audio-separator",
         "file": "model_bs_roformer_ep_317_sdr_12.9755.ckpt"}


MIN_FREE_VRAM_GB = 3.0


def run(ctx, device: str) -> dict:
    from . import SkipStage
    if device == "cuda":
        import torch
        free = torch.cuda.mem_get_info()[0] / 2**30
        if free < MIN_FREE_VRAM_GB:
            raise SkipStage(f"BS-RoFormer needs ~{MIN_FREE_VRAM_GB} GB VRAM, {free:.1f} GB free (GPU shared); "
                            f"htdemucs_ft vocals stand in. Re-run with --force when the GPU is free.")
    else:
        raise SkipStage("BS-RoFormer is skipped on CPU (hours per track); htdemucs_ft vocals stand in.")
    return separate_with(ctx, device, "model_bs_roformer_ep_317_sdr_12.9755.ckpt", "bsroformer", ctx.mix_wav,
                         keep={"vocals": "vocals", "instrumental": "instrumental"})
