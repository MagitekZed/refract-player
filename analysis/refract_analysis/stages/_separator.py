"""Shared wrapper around python-audio-separator."""
from __future__ import annotations

import logging
import re
import shutil
from pathlib import Path

from .. import models
from ..reads import verified_copy


def _load_separator(models_dir: Path, out_dir: Path, model_filename: str, mdxc_segment: int | None):
    from audio_separator.separator import Separator
    kwargs = dict(
        log_level=logging.WARNING,
        model_file_dir=str(models_dir),
        output_dir=str(out_dir),
        output_format="WAV",
        sample_rate=44100,
    )
    if mdxc_segment:
        kwargs["mdxc_params"] = {"segment_size": mdxc_segment, "override_model_segment_size": False,
                                 "batch_size": 1, "overlap": None, "pitch_shift": 0}
    # audio-separator picks CUDA automatically when available; the stage runner hides CUDA
    # (CUDA_VISIBLE_DEVICES="") before torch is imported when device == "cpu".
    sep = Separator(**kwargs)
    sep.load_model(model_filename=model_filename)
    return sep


def separate_with(ctx, device: str, model_filename: str, group: str, input_wav: Path,
                  keep: dict[str, str] | None = None, mdxc_segment: int | None = None) -> dict:
    """Run one audio-separator model on `input_wav`; move outputs to stems/<group>/<name>.wav.

    keep: map from the model's stem label (lowercased, e.g. 'vocals') to our file name.
          None keeps every stem under its lowercased label.
    """
    import torch

    out_dir = ctx.stems_dir / group
    out_dir.mkdir(parents=True, exist_ok=True)
    expected = list((keep or {}).values())
    if expected and all((out_dir / f"{n}.wav").exists() for n in expected):
        return {"cached": True, "stems": {n: str(out_dir / f"{n}.wav") for n in expected}}

    tmp_dir = ctx.work_dir / "tmp_sep" / group
    if tmp_dir.exists():
        shutil.rmtree(tmp_dir)
    tmp_dir.mkdir(parents=True, exist_ok=True)

    # One Separator per model file and device, kept loaded in the worker; its output directory is
    # re-pointed per call (the loaded model instance keeps its own copy of it).
    sep = models.get(f"audio-separator:{model_filename}:{device}:{mdxc_segment or 0}",
                     lambda: _load_separator(ctx.models_dir, tmp_dir, model_filename, mdxc_segment))
    sep.output_dir = str(tmp_dir)
    if getattr(sep, "model_instance", None) is not None:
        sep.model_instance.output_dir = str(tmp_dir)
    # the input is read from a verified copy under the same name (the outputs are named after it)
    with verified_copy(input_wav) as copy:
        outputs = sep.separate(str(copy))

    stems = {}
    for f in outputs:
        p = Path(f)
        if not p.is_absolute():
            p = tmp_dir / p
        m = re.search(r"\(([^)]+)\)", p.name)
        label = (m.group(1) if m else p.stem).strip().lower()
        if keep is not None and label not in keep:
            continue
        name = keep[label] if keep else re.sub(r"[^a-z0-9]+", "_", label)
        dst = out_dir / f"{name}.wav"
        shutil.move(str(p), str(dst))
        stems[name] = str(dst)
    shutil.rmtree(tmp_dir, ignore_errors=True)
    if keep is not None:
        missing = [v for k, v in keep.items() if v not in stems]
        if missing:
            raise RuntimeError(f"{model_filename}: expected stems missing {missing}; got {list(stems)} from {outputs}")
    return {"cached": False, "stems": stems, "raw_outputs": [str(o) for o in outputs],
            "torch_cuda": torch.cuda.is_available()}
