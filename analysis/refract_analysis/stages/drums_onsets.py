"""Signal-level kit pieces: onset detection on each DrumSep piece stem (no learned transcriber).
Velocity = peak sample level of that stem in the 60 ms after the onset, normalised per piece."""
from __future__ import annotations

import numpy as np

MODEL = {"name": "librosa onset_detect (spectral flux, envelope normalised to its 99.5th percentile, 40 ms min gap) per DrumSep piece stem", "package": "librosa"}

PIECE_MAP = {"kick": "kick", "snare": "snare", "toms": "toms", "hh": "hihat", "hihat": "hihat",
             "ride": "ride", "crash": "crash", "cymbals": "cymbals"}


def run(ctx, device: str) -> dict:
    import librosa
    from ..audio import load_mono

    pieces_dir = ctx.stems_dir / "drumsep"
    if not pieces_dir.exists():
        raise FileNotFoundError("drumsep stems missing; run drumsep first")
    out = {}
    for wav in sorted(pieces_dir.glob("*.wav")):
        name = PIECE_MAP.get(wav.stem, wav.stem)
        y, sr = load_mono(wav)
        hop = 256
        oenv = librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop)
        scale = float(np.percentile(oenv, 99.5)) or 1.0
        oenv = oenv / scale  # delta below is then relative to a typical strong onset, not to the loudest spike
        fpm = sr / hop  # frames per second (172 at 44.1 kHz / 256)
        frames = librosa.onset.onset_detect(onset_envelope=oenv, sr=sr, hop_length=hop, units="frames", backtrack=False,
                                            pre_max=int(0.03 * fpm), post_max=1, pre_avg=int(0.10 * fpm),
                                            post_avg=int(0.10 * fpm), delta=0.08, wait=int(0.04 * fpm))
        times = librosa.frames_to_time(frames, sr=sr, hop_length=hop)
        win = int(0.06 * sr)
        ev = []
        for t in times:
            i = int(t * sr)
            seg = y[i: i + win]
            peak = float(np.max(np.abs(seg))) if len(seg) else 0.0
            ev.append([round(float(t), 3), peak])
        if ev:
            mx = max(e[1] for e in ev) or 1.0
            ev = [[t, round(p / mx, 3)] for t, p in ev]
        out[name] = ev
    return {"pieces": out, "piece_files": {PIECE_MAP.get(p.stem, p.stem): str(p) for p in pieces_dir.glob("*.wav")}}
