"""Audio helpers: decode once with ffmpeg, load mono, envelopes. Every file is read through reads.py (verified)."""
from __future__ import annotations

import io
import os
import shutil
import subprocess
from pathlib import Path

import numpy as np
import soundfile as sf

from .reads import read_verified, verified_copy


def decode_to_wav(src: Path, dst: Path, sr: int = 44100) -> None:
    """Decode any input to a 16-bit stereo WAV at `sr`. All layers analyse this file,
    and the viewer plays it, so every timestamp shares one clock.

    ffmpeg decodes a copy of the source made from a verified read (a seekable file under the same name, so the
    output is what a good read of the original gives, for any container), into a part file renamed into place."""
    if dst.exists():
        return
    if not shutil.which("ffmpeg"):
        raise RuntimeError("ffmpeg is not installed, or was after this window was opened: winget install Gyan.FFmpeg, then start Refract again")
    dst.parent.mkdir(parents=True, exist_ok=True)
    part = dst.with_name(dst.stem + ".part" + dst.suffix)
    with verified_copy(src) as copy:
        cmd = [
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
            "-i", str(copy), "-vn", "-ac", "2", "-ar", str(sr), "-c:a", "pcm_s16le", str(part),
        ]
        ran = subprocess.run(cmd, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace")
        if ran.returncode != 0:
            last = (ran.stderr or "").strip().splitlines()[-1:]
            raise RuntimeError(f"ffmpeg could not read {src.name}: {last[0][:300] if last else f'exit {ran.returncode}'}")
    os.replace(part, dst)


def load_mono(path: Path, sr: int | None = None) -> tuple[np.ndarray, int]:
    data, file_sr = sf.read(io.BytesIO(read_verified(path)), dtype="float32", always_2d=True)
    y = data.mean(axis=1)
    if sr is not None and sr != file_sr:
        import soxr
        y = soxr.resample(y, file_sr, sr).astype(np.float32)
        file_sr = sr
    return y, file_sr


def load_stereo(path: Path) -> tuple[np.ndarray, int]:
    data, file_sr = sf.read(io.BytesIO(read_verified(path)), dtype="float32", always_2d=True)
    return data, file_sr


def rms_envelope_db(y: np.ndarray, sr: int, hop_s: float = 0.1, win_s: float = 0.2) -> np.ndarray:
    """RMS level in dBFS on a fixed hop (default 10 Hz). Returns one value per hop."""
    hop = int(round(hop_s * sr))
    win = int(round(win_s * sr))
    n = int(np.ceil(len(y) / hop))
    out = np.full(n, -120.0, dtype=np.float32)
    pad = np.concatenate([y, np.zeros(win, dtype=y.dtype)])
    for i in range(n):
        seg = pad[i * hop : i * hop + win]
        ms = float(np.mean(seg * seg)) if len(seg) else 0.0
        out[i] = 10.0 * np.log10(ms + 1e-12)
    return out


def duration_s(path: Path) -> float:
    info = sf.info(io.BytesIO(read_verified(path)))
    return info.frames / info.samplerate
