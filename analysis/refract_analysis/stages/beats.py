"""Beat This! (Foscarin, Schlüter, Widmer, ISMIR 2024) beats + downbeats, plus frame logits
so the map can carry a per-beat confidence and mark no-grid spans."""
from __future__ import annotations

import os

import numpy as np

MODEL = {"name": "Beat This! final0 (no DBN)", "package": "beat-this"}

CKPT_URL = "https://cloud.cp.jku.at/public.php/dav/files/7ik4RrBKTS273gp/final0.ckpt"
CKPT_SHA1 = "e1506282faf66ca10e8ab50ee26bd542b7b9ff0a"


def checkpoint_path():
    """Where the checkpoint is kept: the torch hub cache, under the name beat_this looks for. (Worked out as
    torch.hub.get_dir does, and not asked of it: whether it is there is also told where torch does not start.)"""
    from pathlib import Path
    home = os.environ.get("TORCH_HOME") or os.path.join(os.environ.get("XDG_CACHE_HOME") or os.path.join("~", ".cache"), "torch")
    return Path(os.path.expanduser(home)) / "hub" / "checkpoints" / "beat_this-final0.ckpt"


def ensure_checkpoint() -> str:
    """torch.hub's downloader fails against the JKU Nextcloud share on this machine; fetch the file
    ourselves into the hub cache (same file name beat_this looks for) and verify its SHA1."""
    import hashlib
    import urllib.request
    dst = str(checkpoint_path())
    if os.path.exists(dst) and os.path.getsize(dst) > 80_000_000:
        return dst
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    # The share's certificate chain does not validate against Python's certifi bundle (expired as of
    # 2026-11); curl validates against the Windows store. Integrity is checked by SHA1 either way.
    import shutil
    import subprocess
    if shutil.which("curl"):
        subprocess.run(["curl", "-sSL", "--max-time", "600", "-o", dst + ".part", CKPT_URL], check=True)
    else:
        import ssl
        ctx = ssl._create_unverified_context()
        req = urllib.request.Request(CKPT_URL, headers={"User-Agent": "refract-analysis/1.0"})
        with urllib.request.urlopen(req, timeout=120, context=ctx) as r, open(dst + ".part", "wb") as f:
            shutil.copyfileobj(r, f)
    from ..reads import read_verified
    sha1 = hashlib.sha1(read_verified(dst + ".part")).hexdigest()
    if sha1 != CKPT_SHA1:
        os.remove(dst + ".part")
        raise RuntimeError(f"Beat This! checkpoint SHA1 mismatch: {sha1}")
    os.replace(dst + ".part", dst)
    return dst


def run(ctx, device: str) -> dict:
    import torch
    from beat_this.inference import Audio2Beats, Audio2Frames
    from ..audio import load_mono

    from .. import models

    y, sr = load_mono(ctx.mix_wav)
    ensure_checkpoint()
    a2f = models.get(f"beat-this:frames:{device}", lambda: Audio2Frames(checkpoint_path="final0", device=device))
    with torch.no_grad():
        beat_logits, downbeat_logits = a2f(y, sr)
    beat_logits = beat_logits.detach().cpu().float().numpy().ravel()
    downbeat_logits = downbeat_logits.detach().cpu().float().numpy().ravel()
    fps = len(beat_logits) / (len(y) / sr)

    a2b = models.get(f"beat-this:beats:{device}", lambda: Audio2Beats(checkpoint_path="final0", device=device, dbn=False))
    beats, downbeats = a2b.frames2beats(torch.from_numpy(beat_logits), torch.from_numpy(downbeat_logits))
    beats = np.asarray(beats, dtype=float)
    downbeats = np.asarray(downbeats, dtype=float)

    np.save(ctx.stages_dir / "beats_logits.npy", np.stack([beat_logits, downbeat_logits]))
    sig = lambda x: 1.0 / (1.0 + np.exp(-x))
    def conf_at(times, logits):
        idx = np.clip(np.round(times * fps).astype(int), 0, len(logits) - 1)
        # max over +-2 frames to tolerate peak-picking offset
        return [float(max(sig(logits[max(0, i - 2): i + 3]).max(), 0.0)) for i in idx]

    return {
        "fps": float(fps),
        "beats": [round(float(b), 4) for b in beats],
        "downbeats": [round(float(d), 4) for d in downbeats],
        "beat_confidence": [round(c, 3) for c in conf_at(beats, beat_logits)],
        "downbeat_confidence": [round(c, 3) for c in conf_at(downbeats, downbeat_logits)],
        "logits_npy": str(ctx.stages_dir / "beats_logits.npy"),
    }
