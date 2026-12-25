"""MuScriptor on the vocal stem, constrained to voice, with classifier-free guidance.

MuScriptor hears sung notes on the full mix but files most of them under other instruments
(acoustic guitar for Hetfield, piano for Adele, strings for Tarja; docs/PILOT-REPORT.md section
13): the synthetic half of its training is soundfont-rendered MIDI, which cannot sing. Fed the
vocal stem with `voice` as the only permitted instrument group it has nowhere else to put them.
Guidance strength 2 (the paper's setting) makes it commit to shouted or strained lines it would
otherwise leave silent and keeps it quiet on an empty stem. The assembler gates the notes by how
far the vocal stem sits below the mix (bleed passages), so this stage records every note.
Runs in 15-25 s per track on the GPU.

Which stem: REFRACT_MUSCRIPTOR_VOCALS_STEM, `htdemucs` (the medium profile) or `bsroformer` (full).
On One the two stems transcribed alike. Demucs routes a choir singing alone to its 'other' stem
(Amaranth's intro: -75 dB in the vocal stem for six seconds) while BS-RoFormer keeps it 8-12 dB
under the mix, so on that stem the choir comes out as vocals; on the Demucs stems it is already in
the map, as the other lane (Basic Pitch on the other stem) and the piano lane (MuScriptor on the
mix files it as acoustic piano). The owner judged that relabelling not worth BS-RoFormer's 140 s a
track, so medium stays on the Demucs stem and the switch is there for full. When the requested
stem is missing (BS-RoFormer skipped on a shared GPU or on CPU) the Demucs stem stands in and the
record says so; the record goes stale when the requested stem appears."""
from __future__ import annotations

import os

MODEL = {"name": "MuScriptor on the vocal stem", "variant": None, "package": "muscriptor",
         "instruments": ["voice"], "cfg_coef": 2.0}
VERSION = 1   # the stem switch (stem_kind, is_stale) did not change what the stage computes on the Demucs stem

STEMS = {"bsroformer": ("bsroformer", "vocals"), "htdemucs": ("htdemucs_ft", "vocals")}


def _wanted_stem() -> str:
    want = os.environ.get("REFRACT_MUSCRIPTOR_VOCALS_STEM", "htdemucs")
    return want if want in STEMS else "htdemucs"


def _pick_stem(ctx):
    want = _wanted_stem()
    for kind in dict.fromkeys([want, "htdemucs"]):
        p = ctx.stem(*STEMS[kind])
        if p.exists():
            return want, kind, p
    raise FileNotFoundError("vocal stem missing; run separate4 first")


def is_stale(ctx, data: dict) -> bool:
    """The profile asks for a stem this record was not made on, and that stem exists now."""
    want = _wanted_stem()
    return (data.get("stem_kind") or "htdemucs") != want and ctx.stem(*STEMS[want]).exists()


def _variant(device: str) -> str:
    v = os.environ.get("REFRACT_MUSCRIPTOR_VOCALS_VARIANT")
    if v:
        return v
    if device != "cuda":
        return "small"
    return "medium"


def run(ctx, device: str, variant: str | None = None) -> dict:
    from muscriptor import NoteEndEvent

    from .. import models
    from ..reads import verified_copy
    from .notes_muscriptor import load

    want, stem_kind, stem = _pick_stem(ctx)
    variant = variant or _variant(device)
    model = models.get(f"muscriptor:{variant}:{device}", lambda: load(variant, device))
    notes: list = []
    with verified_copy(stem) as copy:
        for ev in model.transcribe(str(copy), instruments=list(MODEL["instruments"]), cfg_coef=float(MODEL["cfg_coef"])):
            if isinstance(ev, NoteEndEvent):
                s = ev.start_event
                notes.append([round(float(s.start_time), 3), round(float(ev.end_time), 3), int(s.pitch)])
    notes.sort()
    return {"variant": variant, "stem": str(stem), "stem_kind": stem_kind, "stem_requested": want,
            "instruments": list(MODEL["instruments"]), "cfg_coef": MODEL["cfg_coef"],
            "notes": {"voice": notes}, "n_notes": len(notes)}
