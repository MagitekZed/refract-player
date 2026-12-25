"""One module per stage. Each exposes run(ctx, device) -> dict (JSON-serialisable).

Stages write side files (stems, .npy arrays) under ctx.work_dir and return small
summaries; the runner stores the summary in <work>/<entry>/stages/<stage>.json
together with status, model identity, runtime and the inputs it was made from.

A stage module may also declare:
  MODEL     the model identity (part of the cache key: a different MODEL re-runs the stage)
  VERSION   an integer bumped when the stage's own code changes its output (default 1)
  is_stale(ctx, data) -> bool   extra staleness checks (optional inputs that appeared since)
"""
class SkipStage(Exception):
    """Raised by a stage that decides not to run (e.g. not enough VRAM for a model that is
    useless on CPU). Recorded as status "skipped" with the reason."""


STAGE_ORDER = [
    "prepare",
    "separate4",          # htdemucs_ft: vocals / drums / bass / other
    "separate6",          # htdemucs_6s: guitar / piano (plus its own 4)
    "separate_vocals",    # BS-RoFormer vocals / instrumental
    "drumsep",            # MDX23C DrumSep on the drums stem: kick/snare/toms/hh/ride/crash
    "beats",              # Beat This!
    "structure",          # SongFormer
    "drums_adtof",        # ADTOF (PyTorch port) kick/snare/toms/hihat/cymbals
    "drums_onsets",       # librosa onsets on each DrumSep piece stem
    "notes_muscriptor",   # MuScriptor multi-instrument notes on the mix (largest variant that fits)
    "notes_muscriptor_medium",
    "notes_muscriptor_small",
    "notes_muscriptor_vocals",  # MuScriptor on the vocal stem, voice only, guidance 2
    "notes_basicpitch",   # Basic Pitch on bass / vocals / other / guitar / piano stems
    "loudness",           # BS.1770 (pyloudnorm) + per-stem level envelopes
    "harmony",            # baseline key + per-beat chord templates (chroma)
    "character",          # MuQ-MuLan zero-shot tags + MuQ per-bar embeddings
    "voice",              # a woman's or a man's voice: the vocal stem's MFCCs, logistic regression (CPU)
]
GPU_STAGES = {"separate4", "separate6", "separate_vocals", "drumsep", "beats", "structure",
              "drums_adtof", "notes_muscriptor", "notes_muscriptor_medium", "notes_muscriptor_small",
              "notes_muscriptor_vocals", "character"}

# What each stage reads. The cache stamps a record with the finish time of every input stage; when an
# input is re-made, the record is stale. Separation stages read only the decoded mix, so they are
# never invalidated by a later model swap.
DEPENDS = {
    "prepare": (),
    "separate4": ("prepare",),
    "separate6": ("prepare",),
    "separate_vocals": ("prepare",),
    "drumsep": ("separate4",),
    "beats": ("prepare",),
    "structure": ("prepare",),
    "drums_adtof": ("prepare", "separate4"),
    "drums_onsets": ("drumsep",),
    "notes_muscriptor": ("prepare",),
    "notes_muscriptor_medium": ("prepare",),
    "notes_muscriptor_small": ("prepare",),
    "notes_muscriptor_vocals": ("separate4", "separate_vocals"),
    "notes_basicpitch": ("separate4", "separate6", "separate_vocals"),
    "loudness": ("prepare", "separate4", "separate6", "separate_vocals", "drumsep"),
    "harmony": ("separate4", "beats"),
    "character": ("prepare", "structure", "beats"),
    "voice": ("separate4", "notes_muscriptor_vocals", "loudness"),
}

# Profiles: which stages a run executes, and per-stage options passed to the stage as environment
# variables (REFRACT_*). Measured on the pilot (docs/PILOT-REPORT.md section 7).
PROFILES = {
    # everything: every separation, both ADTOF passes, the onset detector, MuScriptor large on the mix
    # and medium on the vocal stem. The assembler picks kit sources by consensus here (every source is
    # a candidate). For comparisons, not the default.
    "full": {
        "stages": [st for st in STAGE_ORDER if st not in ("notes_muscriptor_medium", "notes_muscriptor_small")],
        "env": {"REFRACT_MUSCRIPTOR_VOCALS_VARIANT": "medium", "REFRACT_MUSCRIPTOR_VOCALS_STEM": "bsroformer"},
        # what the assembler may use when building this profile's map
        "sources": {"muscriptor": ["notes_muscriptor", "notes_muscriptor_medium", "notes_muscriptor_small"],
                    "vocals_stem": "roformer", "adtof_stem": True, "bp_skip": [], "kit_primary": None},
    },
    # THE profile (owner's decision 2026-11-07, after reviewing eight tracks; docs/PILOT-REPORT.md
    # section 13): MuScriptor medium is the transcriber for the kit and the pitched lanes, a second
    # MuScriptor pass on the Demucs vocal stem (voice only, guidance 2) is the vocals lane, ADTOF on the
    # mix is kept as a cheap checker, Basic Pitch on the bass / other / vocal stems as the fallback.
    # DrumSep, the onset detector, the 6-stem pass and BS-RoFormer are gone: about two minutes per
    # minute of music (Sk8er Boi 3:24 in 6.1 min, Get Lucky 6:06 in 13.3; MuScriptor medium a third,
    # SongFormer on the CPU a quarter, model reloads about a minute). (BS-RoFormer's vocal stem would turn a choir Demucs routes to
    # 'other' into vocals, Amaranth's intro; the owner judged that relabelling not worth 140 s a track,
    # since the notes are in the other and piano lanes already. The stem switch stays for full.)
    "medium": {
        "stages": ["prepare", "separate4", "beats", "structure", "drums_adtof", "notes_muscriptor_medium",
                   "notes_muscriptor_vocals", "notes_basicpitch", "loudness", "harmony", "character", "voice"],
        "env": {"REFRACT_ADTOF_MIX_ONLY": "1", "REFRACT_BP_SKIP": "piano,guitar", "REFRACT_MUSCRIPTOR_VOCALS_VARIANT": "medium",
                "REFRACT_MUSCRIPTOR_VOCALS_STEM": "htdemucs"},
        "sources": {"muscriptor": ["notes_muscriptor_medium"], "vocals_stem": "demucs", "adtof_stem": False,
                    "bp_skip": ["piano", "guitar"], "kit_primary": "muscriptor"},
    },
    # the light version of the same shape with MuScriptor small and the Demucs vocal stem (no BS-RoFormer)
    "lean": {
        "stages": ["prepare", "separate4", "beats", "structure", "drums_adtof", "notes_muscriptor_small",
                   "notes_muscriptor_vocals", "notes_basicpitch", "loudness", "harmony", "character", "voice"],
        "env": {"REFRACT_ADTOF_MIX_ONLY": "1", "REFRACT_BP_SKIP": "piano,guitar", "REFRACT_MUSCRIPTOR_VOCALS_VARIANT": "small",
                "REFRACT_MUSCRIPTOR_VOCALS_STEM": "htdemucs"},
        "sources": {"muscriptor": ["notes_muscriptor_small"], "vocals_stem": "demucs", "adtof_stem": False,
                    "bp_skip": ["piano", "guitar"], "kit_primary": "muscriptor"},
    },
    # lean without the two slow optional layers (structure on CPU, MuQ character)
    "dev": {
        "stages": ["prepare", "separate4", "beats", "drums_adtof", "notes_muscriptor_small",
                   "notes_muscriptor_vocals", "notes_basicpitch", "loudness", "harmony", "voice"],
        "env": {"REFRACT_ADTOF_MIX_ONLY": "1", "REFRACT_BP_SKIP": "piano,guitar", "REFRACT_MUSCRIPTOR_VOCALS_VARIANT": "small",
                "REFRACT_MUSCRIPTOR_VOCALS_STEM": "htdemucs"},
        "sources": {"muscriptor": ["notes_muscriptor_small"], "vocals_stem": "demucs", "adtof_stem": False,
                    "bp_skip": ["piano", "guitar"], "kit_primary": "muscriptor"},
    },
}
DEFAULT_PROFILE = "medium"
