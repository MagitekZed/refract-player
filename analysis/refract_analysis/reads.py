"""Verified file reads: every file the analysis reads is read until two reads in a row agree.

On the owner's machine (2026-11-11) a read from the O: drive that misses the OS cache came back damaged about one
time in two (six of eleven decoded mixes hashed wrong on their first read and right on every read after; two source
files hashed wrong once and opened stray cache entries; two runs of the tag stage disagreed on ten tracks of twelve).
Nothing in the package reads a file except through this module:

- `sha256_file`      the source's hash (the cache key);
- `read_verified`    a file's bytes; `audio.py` decodes WAVs from them through `io.BytesIO`;
- `read_json`        stage records, cache markers, the local config, maps and verdicts;
- `load_npy`         the `.npy` side files (Beat This! logits, the drum band envelopes);
- `verified_copy`    for code that opens a file by its path itself (ffmpeg, audio-separator, ADTOF, Basic Pitch and
                     MuScriptor on the mix or a stem; ADTOF's weights and Basic Pitch's ONNX model, which sit in the
                     venv): a copy made from a verified read, in a fresh directory on the system's temp drive under the
                     same file name, so the library reads exactly the bytes a good read of the original gives.

Not covered: model files a library finds by itself (audio-separator's checkpoints in the work dir's `models/`; the
Hugging Face and torch hub caches) and the Python packages themselves.

A file whose reads never agree raises `ReadsDisagree`, which is not an `OSError`: callers that treat an unreadable
file as missing (and would quietly re-run a stage) do not swallow it.
"""
from __future__ import annotations

import hashlib
import io
import json
import shutil
import tempfile
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

VERIFY_READS = 6


class ReadsDisagree(RuntimeError):
    """No two reads of a file in a row agreed."""


def _sha256_once(path: Path, chunk: int = 1 << 20) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while True:
            b = f.read(chunk)
            if not b:
                break
            h.update(b)
    return h.hexdigest()


def sha256_file(path: Path, chunk: int = 1 << 20) -> str:
    """The file's hash, read until two reads in a row agree (streams; never holds the file)."""
    prev = None
    for _ in range(VERIFY_READS):
        h = _sha256_once(path, chunk)
        if h == prev:
            return h
        prev = h
    raise ReadsDisagree(f"{path}: no two reads in a row agreed in {VERIFY_READS} tries")


def read_verified(path: Path) -> bytes:
    """The file's bytes, read until two reads in a row agree."""
    prev = None
    for _ in range(VERIFY_READS):
        data = Path(path).read_bytes()
        if prev is not None and data == prev:
            return data
        prev = data
    raise ReadsDisagree(f"{path}: no two reads in a row agreed in {VERIFY_READS} tries")


def read_json(path: Path) -> Any:
    """A UTF-8 JSON file, from a verified read."""
    # (a file saved by Notepad or PowerShell may begin with a byte-order mark)
    return json.loads(read_verified(path).decode("utf-8-sig"))


def load_npy(path: Path):
    """A `.npy` array, from a verified read."""
    import numpy as np
    return np.load(io.BytesIO(read_verified(path)))


@contextmanager
def verified_copy(path: Path) -> Iterator[Path]:
    """A path to a copy of the file made from a verified read, for code that opens the file itself. The copy keeps the
    file name (audio-separator names its outputs after it) and is removed on exit."""
    path = Path(path)
    data = read_verified(path)
    d = tempfile.mkdtemp(prefix="refract-read-")
    try:
        p = Path(d) / path.name
        p.write_bytes(data)
        del data
        yield p
    finally:
        shutil.rmtree(d, ignore_errors=True)
