"""MuScriptor medium variant, for comparison against the auto-picked (largest that fits) variant."""
from __future__ import annotations

from .notes_muscriptor import run as _run

MODEL = {"name": "MuScriptor", "variant": "medium", "package": "muscriptor"}


def run(ctx, device: str) -> dict:
    return _run(ctx, device, variant="medium")
