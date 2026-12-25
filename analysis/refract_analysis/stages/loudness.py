"""ITU-R BS.1770 loudness (pyloudnorm) + per-stem RMS level envelopes at 10 Hz, and the drums
stem's onset transients: a model-free timing reference the assembler uses to measure MuScriptor's
lag and to lock the beat grid onto the kit (the DrumSep piece onsets used to play that role; with
DrumSep gone from the medium profile the lag estimate fell back to the beat grid and read 30 ms
wrong on Amaranth). And the mix's sub band (below 60 Hz): its onsets with how long each rings, the
`sub` lane (2026-11-09, the owner's go-ahead: Sandstorm's signature booms had no lane of their own)."""
from __future__ import annotations

import numpy as np

MODEL = {"name": "pyloudnorm BS.1770-4 (integrated, momentary 400 ms at 10 Hz) + librosa onsets on the drums stem", "package": "pyloudnorm"}
VERSION = 4   # 3: band-limited transients and onset-strength envelopes (low / mid / high) of the drums stem
              # 4: the mix's sub band: its onsets and their ring (the `sub` lane), and its 10 Hz envelope

# the drums stem split by band: kick lives low, snare and toms mid, hats and cymbals high. Each band's
# onset-strength envelope (saved as loudness_drum_bands.npy at ~172 fps) is the per-hit strength the
# assembler reads at every kit hit, and each band's onset peaks are the checker's third vote per piece.
DRUM_BANDS = {"low": (20.0, 150.0), "mid": (150.0, 2000.0), "high": (5000.0, None)}

STEM_ENVELOPES = [("htdemucs_ft", "drums", "drums"), ("htdemucs_ft", "bass", "bass"), ("htdemucs_ft", "vocals", "vocals"),
                  ("bsroformer", "vocals", "vocals_roformer"), ("htdemucs_ft", "other", "other"), ("htdemucs_6s", "guitar", "guitar"), ("htdemucs_6s", "piano", "piano"),
                  ("drumsep", "kick", "kick"), ("drumsep", "snare", "snare"), ("drumsep", "toms", "toms"),
                  ("drumsep", "hh", "hihat"), ("drumsep", "ride", "ride"), ("drumsep", "crash", "crash")]


# the sub band: below 60 Hz (a kick's thump, a sub bass, a boom), read on the mix so it holds whatever stem the
# separation put it in (Sandstorm's booms sit in the drums stem, its bass line in the bass stem)
SUB_BAND_HZ = (20.0, 60.0)
SUB_HOP = 512                 # ~11.6 ms at 44.1 kHz
SUB_RISE_DB = 9.0             # an onset: the band's level rising this much within 60 ms
SUB_RING_DB = 20.0            # the ring: how long the level stays within this of its peak (cut at the next onset)
SUB_FLOOR_DB = 24.0           # ignore onsets peaking more than this under the song's loudest sub moments


def sub_band(y: np.ndarray, sr: int) -> tuple[list, np.ndarray]:
    """The mix's sub band as a lane: [time, strength, ring_s] per onset, and the band itself (for its 10 Hz
    envelope). An onset is a rise of SUB_RISE_DB within 60 ms to a local peak; its strength is the peak against the
    song's 99.5th percentile of the band (1 at or over it, 0 at SUB_FLOOR_DB under); its ring is the time the band
    stays within SUB_RING_DB of the peak, cut at the next onset (capped at 6 s). A kick on every beat rings a beat at
    most; a boom alone rings as long as its tail (Sandstorm's, a second and more): the reading tells them apart, the
    lane only measures."""
    from scipy.signal import butter, sosfiltfilt
    sos = butter(4, [SUB_BAND_HZ[0], SUB_BAND_HZ[1]], btype="bandpass", fs=sr, output="sos")
    ys = sosfiltfilt(sos, y).astype(np.float32)
    hop, win = SUB_HOP, 4 * SUB_HOP
    n = int(np.ceil(len(ys) / hop))
    pad = np.concatenate([ys, np.zeros(win, dtype=ys.dtype)])
    lvl = np.empty(n, dtype=np.float32)
    for i in range(n):
        seg = pad[i * hop: i * hop + win]
        lvl[i] = 10 * np.log10(float(np.mean(seg * seg)) + 1e-12)
    top = float(np.percentile(lvl, 99.5))
    look = max(1, int(round(0.06 * sr / hop)))
    cap = int(round(6.0 * sr / hop))
    out: list = []
    i = look
    while i < n:
        rise = lvl[i] - lvl[i - look]
        if rise >= SUB_RISE_DB and lvl[i] >= top - SUB_FLOOR_DB:
            # climb to the local peak, then measure the ring from it
            p = i
            while p + 1 < n and lvl[p + 1] >= lvl[p]:
                p += 1
            peak = float(lvl[p])
            j = p
            while j + 1 < n and j - p < cap and lvl[j + 1] >= peak - SUB_RING_DB:
                j += 1
            t = (i - look / 2) * hop / sr
            strength = float(min(1.0, max(0.0, 1 - (top - peak) / SUB_FLOOR_DB)))
            out.append([round(t, 3), round(strength, 3), round((j - p) * hop / sr, 3)])
            i = p + look   # one onset per rise
        else:
            i += 1
    for k in range(len(out) - 1):
        out[k][2] = round(min(out[k][2], out[k + 1][0] - out[k][0]), 3)
    return out, ys


def momentary_lufs(meter, data: np.ndarray, sr: int, hop_s: float = 0.1, win_s: float = 0.4) -> np.ndarray:
    """K-weight once (pyloudnorm's own filters), then mean-square over 400 ms windows every 100 ms
    (BS.1770 momentary loudness, ungated)."""
    from scipy.signal import lfilter
    x = data.astype(np.float64, copy=True)
    for f in meter._filters.values():
        x = lfilter(f.b, f.a, x, axis=0)
    G = np.array([1.0, 1.0, 1.0, 1.41, 1.41][: x.shape[1]])
    hop, win = int(hop_s * sr), int(win_s * sr)
    n = int(np.ceil(x.shape[0] / hop))
    pad = np.concatenate([x, np.zeros((win, x.shape[1]), dtype=x.dtype)])
    out = np.empty(n, dtype=np.float32)
    for i in range(n):
        seg = pad[i * hop: i * hop + win]
        z = (seg ** 2).mean(axis=0)
        out[i] = -0.691 + 10 * np.log10(float(np.sum(G * z)) + 1e-12)
    return out


def run(ctx, device: str) -> dict:
    import pyloudnorm as pyln
    from ..audio import load_stereo, load_mono, rms_envelope_db

    data, sr = load_stereo(ctx.mix_wav)
    meter = pyln.Meter(sr)
    integrated = float(meter.integrated_loudness(data))
    mom = momentary_lufs(meter, data, sr)
    np.save(ctx.stages_dir / "loudness_momentary.npy", mom)

    envelopes = {}
    for group, stem, name in STEM_ENVELOPES:
        p = ctx.stem(group, stem)
        if p.exists():
            y, s = load_mono(p)
            envelopes[name] = [round(float(v), 1) for v in rms_envelope_db(y, s)]
    ymix, s = load_mono(ctx.mix_wav)
    envelopes["mix"] = [round(float(v), 1) for v in rms_envelope_db(ymix, s)]
    sub_onsets, ysub = sub_band(ymix, s)
    envelopes["sub"] = [round(float(v), 1) for v in rms_envelope_db(ysub, s)]
    onsets_drums = []
    bands: dict = {}
    bands_npy = None
    hop = 256
    drums = ctx.stem("htdemucs_ft", "drums")
    if drums.exists():
        import librosa
        from scipy.signal import butter, sosfiltfilt
        yd, sd = load_mono(drums)

        def peaks(env):
            frames = librosa.onset.onset_detect(onset_envelope=env, sr=sd, hop_length=hop, units="frames", backtrack=False)
            top = float(np.percentile(env, 99.5)) + 1e-9
            return [[round(float(f * hop / sd), 3), round(float(min(env[f] / top, 1.0)), 3)] for f in frames]

        env = librosa.onset.onset_strength(y=yd, sr=sd, hop_length=hop)
        onsets_drums = peaks(env)
        band_envs = []
        for name, (lo, hi) in DRUM_BANDS.items():
            if hi is None:
                sos = butter(4, lo, btype="highpass", fs=sd, output="sos")
            else:
                sos = butter(4, [lo, min(hi, sd / 2 - 1)], btype="bandpass", fs=sd, output="sos")
            yb = sosfiltfilt(sos, yd).astype(np.float32)
            e = librosa.onset.onset_strength(y=yb, sr=sd, hop_length=hop)
            band_envs.append(e.astype(np.float32))
            bands[name] = {"onsets": peaks(e), "band_hz": [lo, hi]}
        n = min(len(e) for e in band_envs)
        bands_npy = ctx.stages_dir / "loudness_drum_bands.npy"
        np.save(bands_npy, np.stack([e[:n] for e in band_envs]))
    return {"integrated_lufs": round(integrated, 2), "hop_s": 0.1,
            "momentary_lufs": [round(float(v), 1) for v in mom], "envelopes_db": envelopes,
            "onsets_drums": onsets_drums, "drum_bands": bands,
            "sub_band": {"band_hz": list(SUB_BAND_HZ), "onsets": sub_onsets, "rise_db": SUB_RISE_DB, "ring_db": SUB_RING_DB},
            "drum_bands_npy": str(bands_npy) if bands_npy else None, "drum_bands_order": list(DRUM_BANDS), "drum_bands_fps": None if bands_npy is None else sd / hop}


def is_stale(ctx, data: dict) -> bool:
    have = set((data.get("envelopes_db") or {}).keys())
    if "sub_band" not in data:
        return True
    return any(ctx.stem(g, st).exists() and name not in have for g, st, name in STEM_ENVELOPES)
