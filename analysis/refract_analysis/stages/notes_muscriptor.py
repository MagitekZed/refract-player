"""MuScriptor (Kyutai + Mirelo, 2026): multi-instrument notes from the full mix.
Weights are gated (CC BY-NC 4.0): the owner must accept the licence on Hugging Face once."""
from __future__ import annotations

MODEL = {"name": "MuScriptor", "variant": None, "package": "muscriptor"}


def load(variant: str, device: str):
    """The model of a variant, downloaded at its first use. Its page asks for an account and a licence accepted: what
    the person is told where that is missing is said here once, whole (the package's own words run to a page)."""
    from muscriptor import TranscriptionModel
    try:
        return TranscriptionModel.load_model(weights_path=variant, device=device)
    except Exception as e:  # noqa: BLE001
        if type(e).__name__ != "ModelDownloadError":
            raise
        from ..fetch import gated_help
        raise RuntimeError(gated_help(f"MuScriptor/muscriptor-{variant}")) from e


def pick_variant(device: str) -> str:
    if device != "cuda":
        return "small"
    import torch
    free, _ = torch.cuda.mem_get_info()
    if free > 7 * 2**30:
        return "large"
    if free > 2.5 * 2**30:
        return "medium"
    return "small"


def run(ctx, device: str, variant: str | None = None) -> dict:
    from muscriptor import NoteEndEvent

    from .. import models
    from ..reads import verified_copy

    variant = variant or pick_variant(device)
    model = models.get(f"muscriptor:{variant}:{device}", lambda: load(variant, device))
    notes_by_instrument: dict[str, list] = {}
    with verified_copy(ctx.mix_wav) as mix:
        for ev in model.transcribe(str(mix)):
            if isinstance(ev, NoteEndEvent):
                s = ev.start_event
                notes_by_instrument.setdefault(s.instrument, []).append(
                    [round(float(s.start_time), 3), round(float(ev.end_time), 3), int(s.pitch)])
    for inst in notes_by_instrument:
        notes_by_instrument[inst].sort()
    return {"variant": variant, "instruments": {k: len(v) for k, v in notes_by_instrument.items()},
            "notes": notes_by_instrument}
