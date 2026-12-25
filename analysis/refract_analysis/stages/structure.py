"""SongFormer (ASLP-lab, 2025/26) music structure: sections with function labels.

A song over four minutes is read in pieces (the owner's rule, 2026-11-14). The model takes its
long-context features over a whole window in one pass, and its own window is seven minutes: the
memory that pass needs grows with the square of the window (measured on the CPU, where the model
runs on a 12 GB card: 9.4 GiB of working set for a 3:36 song, 16.9 GiB for 4:50, 18.7 GiB for 5:13,
which took a 31 GB machine's available RAM to nothing). The window is the model's own setting
(`config.win_size`, with `hop_size` equal to it: its 30 s features cover one hop, and the two must
be the same length), so reading in pieces sets a number and changes no code of the model's.

What it costs, measured against the whole-song reading on four songs of 4:09 to 5:38 (rock,
electronic, trance), each read by the rule below in two pieces: every section boundary within half a
second in all four; the label the same for 73% to 89% of the song's time (a piece cannot hear that
a section repeats one in another piece); the shows generated from the two readings the same in
three songs, and different in 3 bars of 134 in the fourth. How even the pieces are counts for more
than how long they are: read as 4:00 and 1:13 one song kept 74% of its labels, as 3:00 and 2:13,
89% (another: 61% and 83%). Two-minute pieces lose more (56% and 61% in three pieces; 57% for a
4:09 song in two halves, against 78% as 3:00 and 1:09), and two exact halves lost two boundaries
of fifteen in one song. What it saves: a 6:41 song peaked at 9.7 GiB and left 4.4 GiB of the 31 GB
machine available, where one pass over it would have wanted about 30.
"""
from __future__ import annotations

import os
import sys

MODEL = {"name": "SongFormer (ASLP-lab/SongFormer, HF remote code)", "repo": "ASLP-lab/SongFormer"}
# The model comes with code of its own, which is run: this version of it and no later one, whatever its page holds by then.
REVISION = "a75880ed1b7375ac71860ec6c4fc9c899cf99515"
# In a long-lived worker the CPU lane's process is ended after this stage and a new one started for
# the next (lanes.LaneHost). On the CPU the model and its pass take about 15 GiB of host RAM, and
# dropping the model does not give it back: measured on the owner's machine (2026-11-14), the process
# still held 6.7 GiB when the stage had ended, and held it through the next track. Only the process
# ending returns it. (A stage run as its own process ends with it anyway.)
RETIRE_PROCESS = True

# The owner's rule, in their two sayings of it: "no chunks over four minutes, and if the last chunk
# would be less than one minute, then use 3 minute chunks" (8:40 is 3:00, 3:00, 2:40 and not 4:00,
# 4:00, 0:40), and then, of four minutes, three and a half and three: "we should choose whichever of
# those leads to the most even chunks".
MAX_WINDOW_S = 240
# The windows a long song may be read in. The one taken leaves the most even pieces: the last piece
# the largest share of a full one (no last piece at all is wholly even), and of two as even, the
# longer. (Up to an hour of music the last piece is then under a minute only for a track of 24:31
# to 24:59.)
WINDOWS_S = (MAX_WINDOW_S, 210, 180)
# The model's own window and hop (configuration_songformer.py): the whole of any song up to seven minutes.
MODEL_WINDOW_S = 420
# The model's loop does not step past a last window of 1024 samples or fewer (it would turn for ever):
# such a tail, 43 ms at most, is left off.
MODEL_MIN_SAMPLES = 1024

# No VERSION bump with the windows: a record made from the whole song stays a valid reading of it
# (and is what every song analysed before 2026-11-14 has); a record read in pieces says so
# (`window_s`, `windows`). `--force structure` reads a song again.


def read_whole() -> bool:
    """The switch back: REFRACT_STRUCTURE_WHOLE=1 in the environment, or `"structure_whole": true` in
    the local configuration (the environment wins), reads every song in one pass, as it was."""
    env = os.environ.get("REFRACT_STRUCTURE_WHOLE")
    if env is not None:
        return env.strip() not in ("", "0", "false", "no")
    from ..config import local_option
    return bool(local_option("structure_whole", False))


def window_for(duration_s: float) -> int | None:
    """The window a song of this length is read in, in seconds; None: the whole song in one pass (it
    is no longer than four minutes)."""
    if duration_s <= MAX_WINDOW_S:
        return None
    return max(WINDOWS_S, key=lambda w: (pieces(duration_s, w)[-1] / w, w))


def pieces(duration_s: float, window_s: int) -> list[float]:
    """The lengths of the pieces a song is read in with this window: full windows, then what is left."""
    n = int(duration_s // window_s)
    tail = duration_s - n * window_s
    return [float(window_s)] * n + ([round(tail, 3)] if tail > 1e-9 else [])


def set_window(model, n_samples: int, sr: int, whole: bool) -> tuple[int, int | None, int]:
    """Set the model's window for a song of `n_samples` and say how it will be read: the samples to
    give it, the window in seconds (None: the model's own, the whole song) and how many pieces."""
    window = None if whole else window_for(n_samples / sr)
    model.config.win_size = model.config.hop_size = window or MODEL_WINDOW_S
    if window is None:
        return n_samples, None, 1
    tail = n_samples % (window * sr)
    if 0 < tail <= MODEL_MIN_SAMPLES:
        n_samples -= tail
    return n_samples, window, -(-n_samples // (window * sr))


def fetch_model() -> str:
    """The model's folder, downloaded at its first use (without its weights in the two other formats they are kept in)."""
    from huggingface_hub import snapshot_download
    return snapshot_download(repo_id=MODEL["repo"], repo_type="model", revision=REVISION,
                             ignore_patterns=["SongFormer.pt", "SongFormer.safetensors"])


def run(ctx, device: str) -> dict:
    from ..config import ensure_shims_on_path
    ensure_shims_on_path()  # provides the msaf stub the remote code imports

    import numpy as np
    import torch
    from transformers import AutoModel
    from ..audio import load_mono

    local_dir = fetch_model()
    if local_dir not in sys.path:
        sys.path.insert(0, local_dir)
    os.environ["SONGFORMER_LOCAL_DIR"] = local_dir

    from .. import models

    def load():
        m = AutoModel.from_pretrained(local_dir, trust_remote_code=True, low_cpu_mem_usage=False)
        return m.to(device).eval()
    # keep=False: SongFormer on the CPU fallback holds ~10 GB of host RAM; the worker must not keep it
    model = models.get(f"songformer:{device}", load, keep=False)

    y, _ = load_mono(ctx.mix_wav, sr=24000)
    audio = np.asarray(y, dtype=np.float32)
    n, window, windows = set_window(model, len(audio), 24000, read_whole())
    if window is not None:
        print(f"[structure] {len(audio) / 24000:.0f} s read in {windows} pieces of {window} s at most", flush=True)
    # fp32 on whichever device: bf16 autocast did not shrink MuQ's attention block on long tracks
    # (it OOMs before that point) and broke the post-processing on short ones (BFloat16 -> numpy).
    precision = "fp32"
    with torch.no_grad():
        result = model(audio[:n])
    del model
    if device == "cuda":
        torch.cuda.empty_cache()
    sections = [{"start": round(float(s["start"]), 3), "end": round(float(s["end"]), 3), "label": str(s["label"])}
                for s in result]
    data = {"sections": sections, "label_set": sorted({s["label"] for s in sections}), "local_dir": local_dir,
            "precision": precision}
    if window is not None:
        # (only where a song was read in pieces: a record of a whole-song reading is as it always was)
        data.update(window_s=window, windows=windows)
    return data
