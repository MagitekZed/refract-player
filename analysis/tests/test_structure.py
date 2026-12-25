"""How a song is given to SongFormer: whole up to four minutes, in pieces beyond (stages/structure.py).

    cd analysis && uv run python -m unittest discover -s tests -v

The owner's rule, 2026-11-14: "no chunks over four minutes, and if the last chunk would be less than one minute,
then use 3 minute chunks. so if a song was 8:40, instead of 4, 4, and 40 seconds, it would be 3, 3, and 2:40", and
then, of chunks of four minutes, three and a half and three: "we should choose whichever of those leads to the most
even chunks".
No model runs here.
"""
from __future__ import annotations

import json
import os
import tempfile
import types
import unittest
from pathlib import Path
from unittest import mock

from refract_analysis import config
from refract_analysis.stages import structure as st

SR = 24000


def mmss(text: str) -> float:
    m, s = text.split(":")
    return int(m) * 60 + float(s)


def model():
    return types.SimpleNamespace(config=types.SimpleNamespace(win_size=420, hop_size=420))


class TheRule(unittest.TestCase):
    def read(self, length: str) -> list[float]:
        d = mmss(length)
        w = st.window_for(d)
        return [d] if w is None else st.pieces(d, w)

    def test_a_song_of_four_minutes_or_less_is_read_whole(self):
        for length in ("0:30", "2:10", "3:36", "4:00"):
            self.assertIsNone(st.window_for(mmss(length)), length)

    def test_the_owners_example(self):
        self.assertEqual(self.read("8:40"), [180, 180, 160], "3:00, 3:00 and 2:40, not 4:00, 4:00 and 0:40")

    def test_no_piece_over_four_minutes(self):
        for d in range(241, 1500, 7):
            w = st.window_for(d)
            self.assertIsNotNone(w, d)
            self.assertLessEqual(max(st.pieces(d, w)), 240, d)
            self.assertAlmostEqual(sum(st.pieces(d, w)), d, places=6, msg=f"the pieces are the whole song ({d})")

    def test_of_four_three_and_a_half_and_three_minutes_the_window_that_leaves_the_most_even_pieces(self):
        # the owner, of those three: "we should choose whichever of those leads to the most even chunks"
        self.assertEqual(self.read("5:13"), [180, 133], "not 4:00 and 1:13")
        self.assertEqual(self.read("5:38"), [180, 158])
        self.assertEqual(self.read("4:09"), [180, 69])
        self.assertEqual(self.read("6:41"), [210, 191])
        self.assertEqual(self.read("7:27"), [240, 207])
        self.assertEqual(self.read("9:25"), [210, 210, 145])
        self.assertEqual(self.read("12:20"), [210, 210, 210, 110], "four minutes and three both leave twenty seconds")
        for d in range(241, 3000, 13):
            share = {w: st.pieces(d, w)[-1] / w for w in (240, 210, 180)}
            self.assertEqual(share[st.window_for(d)], max(share.values()), f"{d} s: {share}")

    def test_no_last_piece_is_wholly_even_and_of_two_as_even_the_longer_window_is_taken(self):
        self.assertEqual(self.read("6:00"), [180, 180])
        self.assertEqual(self.read("7:00"), [210, 210])
        self.assertEqual(self.read("8:00"), [240, 240])
        self.assertEqual(self.read("12:00"), [240, 240, 240], "three of four minutes, not four of three")
        self.assertEqual(self.read("14:00"), [210, 210, 210, 210])

    def test_the_last_piece_is_never_under_a_minute_for_a_song_under_twenty_four_minutes(self):
        for d in range(241, 24 * 60 + 31):
            self.assertGreaterEqual(st.pieces(d, st.window_for(d))[-1], 60, f"{d} s")
        self.assertEqual(self.read("24:31"), [180] * 8 + [31], "(where the three windows all leave less)")


class TheSwitchBack(unittest.TestCase):
    def setUp(self) -> None:
        env = mock.patch.dict(os.environ)
        env.start()
        self.addCleanup(env.stop)
        os.environ.pop("REFRACT_STRUCTURE_WHOLE", None)

    def test_in_pieces_unless_asked_otherwise(self):
        with mock.patch("refract_analysis.config.local_option", return_value=False):
            self.assertFalse(st.read_whole())

    def test_the_environment_or_the_local_configuration_asks_for_the_whole_song(self):
        with mock.patch("refract_analysis.config.local_option", return_value=False):
            os.environ["REFRACT_STRUCTURE_WHOLE"] = "1"
            self.assertTrue(st.read_whole())
        with mock.patch("refract_analysis.config.local_option", return_value=True) as opt:
            os.environ.pop("REFRACT_STRUCTURE_WHOLE")
            self.assertTrue(st.read_whole())
            opt.assert_called_once_with("structure_whole", False)
            os.environ["REFRACT_STRUCTURE_WHOLE"] = "0"
            self.assertFalse(st.read_whole(), "the environment wins")

    def test_an_option_of_the_local_configuration(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "tracks.local.json"
            with mock.patch("refract_analysis.config._config_path", return_value=p):
                self.assertEqual(config.local_option("structure_whole", "unset"), "unset", "a file that is not there")
                p.write_text(json.dumps({"tracks": {}, "work_dir": d, "structure_whole": True}), encoding="utf-8")
                self.assertIs(config.local_option("structure_whole", False), True)
                self.assertEqual(config.local_option("something_else", 7), 7)
                p.write_text("{ not json", encoding="utf-8")
                self.assertEqual(config.local_option("structure_whole", "unset"), "unset", "a file that will not read")
            with mock.patch("refract_analysis.config._config_path", return_value=None):
                self.assertEqual(config.local_option("structure_whole", "unset"), "unset")


class TheModelsWindow(unittest.TestCase):
    def test_a_long_song_sets_the_window_and_the_hop_together(self):
        m = model()
        n, window, windows = st.set_window(m, int(447 * SR), SR, whole=False)
        self.assertEqual((m.config.win_size, m.config.hop_size), (240, 240), "the model keeps its two features the same length only if they are equal")
        self.assertEqual((n, window, windows), (447 * SR, 240, 2))
        n, window, windows = st.set_window(m, int(520 * SR), SR, whole=False)
        self.assertEqual((m.config.win_size, m.config.hop_size, window, windows), (180, 180, 180, 3))

    def test_a_short_song_and_the_switch_leave_the_model_as_it_comes(self):
        m = model()
        m.config.win_size = m.config.hop_size = 180          # (as a longer song before it left them)
        self.assertEqual(st.set_window(m, int(216 * SR), SR, whole=False), (216 * SR, None, 1))
        self.assertEqual((m.config.win_size, m.config.hop_size), (420, 420))
        m.config.win_size = m.config.hop_size = 180
        self.assertEqual(st.set_window(m, int(313 * SR), SR, whole=True), (313 * SR, None, 1), "the switch: the whole song in one pass")
        self.assertEqual((m.config.win_size, m.config.hop_size), (420, 420))

    def test_a_last_piece_the_models_loop_would_never_leave_is_left_off(self):
        m = model()
        # eight minutes and 500 samples: the model does not step past a window of 1024 samples or fewer
        n, window, windows = st.set_window(m, 480 * SR + 500, SR, whole=False)
        self.assertEqual(window, 180, "(a last piece of 21 ms is the least even of all: three-minute pieces)")
        self.assertEqual((n, windows), (480 * SR + 500, 3))
        with mock.patch.object(st, "window_for", return_value=240):
            n, window, windows = st.set_window(m, 480 * SR + 500, SR, whole=False)
        self.assertEqual((n, windows), (480 * SR, 2), "the 500 samples are not given to it")
        with mock.patch.object(st, "window_for", return_value=240):
            n, _, windows = st.set_window(m, 480 * SR + 2000, SR, whole=False)
        self.assertEqual((n, windows), (480 * SR + 2000, 3), "a piece it can step past is read")


if __name__ == "__main__":
    unittest.main()
