from __future__ import annotations

from ..audio import decode_to_wav, duration_s
from ..reads import sha256_file

MODEL = {"name": "ffmpeg decode", "version": None}


def run(ctx, device: str) -> dict:
    decode_to_wav(ctx.audio_path, ctx.mix_wav)
    return {
        "mix_wav": str(ctx.mix_wav),
        "duration_s": duration_s(ctx.mix_wav),
        "sample_rate": 44100,
        "source_sha256": sha256_file(ctx.audio_path),
        "source_path": str(ctx.audio_path),
    }
