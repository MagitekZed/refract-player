"""The voice stage (stages/voice.py): the windows where the voice sings most, the vocal notes gated as the map's vocals
lane is, the model's shape and its score.

    cd analysis && uv run python -m unittest discover -s tests -v

No audio here: the windows and the gate on made-up notes and envelopes, the score on the model file.
"""
from __future__ import annotations

import json
import math
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

import numpy as np

from refract_analysis.reads import read_json
from refract_analysis.stages import voice


class Windows(unittest.TestCase):
    def test_most_sung_apart_and_enough(self):
        # sung 20-40 s densely, 60-65 s a little, a lone blip at 90 s
        notes = [[20 + k * 0.5, 20 + k * 0.5 + 0.45, 60] for k in range(40)] + [[60 + k, 60.4 + k, 62] for k in range(5)] + [[90, 90.3, 64]]
        ws = voice.windows(notes, 120.0)
        self.assertTrue(all(abs(a - b) >= voice.WIN for a in ws for b in ws if a is not b), ws)
        self.assertTrue(any(20 <= s <= 30 for s in ws), "the dense stretch is read")
        self.assertFalse(any(82 <= s <= 90 for s in ws), "a window singing under LEAST seconds is not")
        self.assertEqual(voice.windows([], 120.0), [])


class Gate(unittest.TestCase):
    def test_bleed_and_glitches_out(self):
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            notes = [[1.0, 1.5, 60], [5.0, 5.5, 62], [7.0, 7.0, 64]]   # the last zero-length: a glitch
            (d / "notes_muscriptor_vocals.json").write_text(json.dumps({"status": "ok", "data": {"notes": {"voice": notes}}}), encoding="utf-8")
            env = {"mix": [-10.0] * 100, "vocals": [-15.0] * 40 + [-40.0] * 60}   # the stem 30 dB under the mix from 4 s
            (d / "loudness.json").write_text(json.dumps({"status": "ok", "data": {"hop_s": 0.1, "envelopes_db": env}}), encoding="utf-8")
            ctx = SimpleNamespace(stage_json=lambda s: d / f"{s}.json")
            self.assertEqual(voice.sung(ctx, read_json), [[1.0, 1.5, 60]])


class Model(unittest.TestCase):
    def test_shape_and_score(self):
        m = json.loads(voice.WEIGHTS.read_text(encoding="utf-8"))
        n = 2 * voice.N_MFCC
        self.assertEqual((len(m["mean"]), len(m["scale"]), len(m["coef"])), (n, n, n))
        x = np.array(m["mean"])                      # the mean voice: the intercept alone
        self.assertAlmostEqual(voice.score(x, m), 1 / (1 + math.exp(-m["intercept"])), places=9)
        # along the weights, more of a woman's voice
        step = np.array(m["coef"]) * np.array(m["scale"])
        self.assertGreater(voice.score(x + step, m), voice.score(x, m))


if __name__ == "__main__":
    unittest.main()
