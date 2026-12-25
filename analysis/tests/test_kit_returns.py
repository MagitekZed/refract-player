"""The kit back late from a rest (songmap._late_returns): the checker's run of hits up to the lanes' own return.

    cd analysis && uv run python -m unittest discover -s tests -v

No model runs here: the lanes, the checker's hits, the stem's transients and its level are written out by hand.
"""
from __future__ import annotations

import unittest

from refract_analysis.songmap import (
    KIT_RETURN_FLOOR_DB,
    KIT_RETURN_GAP_S,
    KIT_RETURN_LEAD_S,
    KIT_RETURN_QUIET_S,
    _late_returns,
)

HOP = 0.1
PRIMARY = "muscriptor"
PLAYING, RESTING = -15.0, -60.0


def every(start: float, end: float, step: float = 0.5) -> list[float]:
    out, t = [], start
    while t < end - 1e-9:
        out.append(round(t, 3))
        t += step
    return out


class Song:
    """A kit that plays to 10 s, rests, and is back at 30 s: the lanes (kick on the half second, snare on the
    second), a checker that has every hit of the lanes, the stem's transients under them, and the stem's level
    (playing where the lanes play, resting between). A case adds what the checker hears in the rest."""

    def __init__(self, back: float = 30.0, source: str = "muscriptor_drums") -> None:
        self.back = back
        lane = {"kick": every(0, 10) + every(back, back + 10), "snare": every(0, 10, 1.0) + every(back, back + 10, 1.0),
                "hihat": every(0.25, 10) + every(back + 0.25, back + 10), "toms": [9.5], "cymbals": [0.0, back]}
        self.parts = {q: {"source": source, "events": [[t, 1.0] for t in ts]} for q, ts in lane.items()}
        self.checker = {q: list(ts) for q, ts in lane.items()}
        self.band = {"low": list(lane["kick"]), "mid": list(lane["snare"]) + list(lane["toms"]), "high": list(lane["hihat"]) + list(lane["cymbals"])}
        self.loud = [(0.0, 10.5), (back - 0.1, back + 10.5)]
        self.level = {}

    def hears(self, piece: str, times: list[float], transient: bool = True, level: float | None = PLAYING) -> "Song":
        """The checker's hits in `piece`, with (or without) the stem's transient under each, the stem at `level` there."""
        self.checker[piece] = sorted(self.checker[piece] + times)
        if transient:
            band = {"kick": "low", "snare": "mid", "toms": "mid", "hihat": "high", "cymbals": "high"}[piece]
            self.band[band] = sorted(self.band[band] + times)
        for t in times:
            self.level[t] = level
        return self

    def run(self) -> dict | None:
        n = int((self.back + 12) / HOP)
        env = [PLAYING if any(a <= k * HOP < b for a, b in self.loud) else RESTING for k in range(n)]
        for t, db in self.level.items():
            if db is not None:
                for k in range(int(t / HOP), int(t / HOP) + 2):
                    env[k] = max(env[k], db) if db > RESTING else db
        cands = {q: {"adtof_mix": [[t, 1.0] for t in ts]} for q, ts in self.checker.items()}
        return _late_returns(self.parts, cands, {k: sorted(v) for k, v in self.band.items()}, [], {"drums": env}, HOP, PRIMARY)

    def times(self, piece: str) -> list[float]:
        return [e[0] for e in self.parts[piece]["events"]]


FILL = [28.2, 28.5, 28.8, 29.1, 29.4, 29.7]


class LateReturns(unittest.TestCase):
    def test_a_fill_before_the_lanes_come_back_is_taken(self):
        s = Song().hears("snare", FILL)
        before = len(s.times("snare"))
        out = s.run()
        self.assertIsNotNone(out)
        self.assertEqual(len(out["returns"]), 1)
        r = out["returns"][0]
        self.assertEqual((r["start"], r["end"], r["hits"]), (28.2, 29.7, {"snare": 6}))
        self.assertAlmostEqual(r["late_s"], 1.8, places=2)             # the lanes' own next hit is at 30 s
        self.assertGreater(r["quiet_s"], 18)                           # from the lanes' last hit (9.75 s)
        self.assertEqual(out["hits"], 6)
        self.assertEqual(len(s.times("snare")), before + 6)
        for t in FILL:
            self.assertIn(t, s.times("snare"))
        self.assertEqual(s.times("snare"), sorted(s.times("snare")))
        splice = s.parts["snare"]["splices"][-1]
        self.assertEqual((splice["source"], splice["hits"], splice["start"], splice["end"]), ("adtof_mix", 6, 28.2, 29.7))
        self.assertNotIn("splices", s.parts["kick"])                   # a lane with nothing to take is not touched

    def test_the_fills_pieces_go_each_to_its_own_lane(self):
        s = Song().hears("snare", [28.2, 28.5, 28.8]).hears("kick", [28.2, 29.3, 29.8])
        out = s.run()
        self.assertEqual(out["returns"][0]["hits"], {"kick": 3, "snare": 3})
        self.assertIn(29.3, s.times("kick"))
        self.assertNotIn(29.3, s.times("snare"))

    def test_the_songs_first_entry_is_a_return(self):
        s = Song()
        for q in s.parts:                                              # nothing before 30 s: the song opens without its kit
            s.parts[q]["events"] = [e for e in s.parts[q]["events"] if e[0] >= 30]
            s.checker[q] = [t for t in s.checker[q] if t >= 30]
        s.loud = [(29.9, 40.5)]
        s.hears("snare", FILL)
        out = s.run()
        self.assertEqual(out["returns"][0]["hits"], {"snare": 6})
        self.assertAlmostEqual(out["returns"][0]["quiet_s"], 28.2, places=2)

    def test_a_groove_the_lanes_dropped_is_left_to_the_carry(self):
        """The checker plays on from the lanes' last hit to their next: a piece the transcriber gave back empty,
        not a rest. (The wider fill moved eight songs' readings; it waits for the owner.)"""
        s = Song(back=15.0).hears("kick", every(10.0, 15.0)).hears("snare", every(10.0, 15.0, 1.0))
        self.assertIsNone(s.run())
        self.assertNotIn(12.0, s.times("kick"))

    def test_a_bar_of_rest_inside_a_dropped_groove_is_no_rest(self):
        """Becoming Insane's bar before its first drop: the checker plays, stops for a bar, and plays up to the
        lanes' return. The stop is shorter than a rest, so the run after it is not taken."""
        short = KIT_RETURN_QUIET_S - 0.35
        s = Song(back=16.0).hears("kick", every(10.0, 12.6)).hears("snare", every(12.5 + short, 15.9, 0.5))
        self.assertIsNone(s.run())
        s = Song(back=16.0).hears("kick", every(10.0, 12.6)).hears("snare", every(12.5 + KIT_RETURN_QUIET_S + 0.2, 15.9, 0.5))
        self.assertIsNotNone(s.run())                                  # ... and a stop as long as a rest is one

    def test_a_stray_hit_in_the_rest_does_not_join_the_run(self):
        s = Song().hears("snare", [20.0] + FILL)
        out = s.run()
        self.assertEqual(out["returns"][0]["hits"], {"snare": 6})
        self.assertAlmostEqual(out["returns"][0]["quiet_s"], 8.2, places=2)   # the rest is counted from the stray hit
        self.assertNotIn(20.0, s.times("snare"))

    def test_the_run_is_hits_no_further_apart_than_the_gap(self):
        wide = round(KIT_RETURN_GAP_S + 0.15, 2)
        s = Song().hears("snare", [29.7 - 3 * wide, 29.7 - 2 * wide, 29.7 - wide, 29.7])
        self.assertIsNone(s.run())                                     # four hits, each alone
        near = round(KIT_RETURN_GAP_S - 0.05, 2)
        s = Song().hears("snare", [round(29.7 - k * near, 2) for k in (3, 2, 1, 0)])
        self.assertEqual(s.run()["returns"][0]["hits"], {"snare": 4})

    def test_a_run_that_stops_short_of_the_lanes_is_not_their_return(self):
        s = Song().hears("snare", [t - (KIT_RETURN_LEAD_S + 0.3) for t in FILL])
        self.assertIsNone(s.run())
        s = Song().hears("snare", [round(t - (KIT_RETURN_LEAD_S - 0.4), 2) for t in FILL])
        self.assertIsNotNone(s.run())

    def test_two_hits_are_not_a_return(self):
        self.assertIsNone(Song().hears("snare", [29.4, 29.7]).run())
        self.assertIsNotNone(Song().hears("snare", [29.1, 29.4, 29.7]).run())

    def test_a_hit_with_no_transient_of_the_stem_under_it_does_not_stand(self):
        s = Song().hears("snare", FILL, transient=False)
        self.assertIsNone(s.run())
        self.assertNotIn(28.2, s.times("snare"))

    def test_a_hit_where_the_stem_is_quiet_does_not_stand(self):
        self.assertIsNone(Song().hears("snare", FILL, level=PLAYING - 9).run())      # more than 8 dB under the kit's level
        self.assertIsNotNone(Song().hears("snare", FILL, level=PLAYING - 7).run())

    def test_a_hit_on_top_of_the_lanes_next_is_that_hit_heard_again(self):
        s = Song().hears("snare", [29.1, 29.4, 29.7, 29.95])
        out = s.run()
        self.assertEqual(out["returns"][0]["hits"], {"snare": 3})
        self.assertNotIn(29.95, s.times("snare"))

    def test_toms_and_cymbals_are_never_taken(self):
        s = Song().hears("toms", FILL).hears("cymbals", FILL)
        self.assertIsNone(s.run())

    def test_a_lane_of_another_source_takes_nothing(self):
        s = Song(source="adtof_drums").hears("snare", FILL)
        self.assertIsNone(s.run())
        s = Song().hears("snare", FILL).hears("kick", [28.2, 28.8, 29.4])
        s.parts["kick"]["source"] = "owner_tab"
        self.assertEqual(s.run()["returns"][0]["hits"], {"snare": 6})

    def test_lanes_whose_hits_sit_in_a_silent_stem_are_no_yardstick(self):
        """A Way Away and the cello Sandman: a few 'kit' hits where the drums stem is all but silent put the kit's
        level so low that anything stands against it."""
        s = Song().hears("snare", FILL, level=KIT_RETURN_FLOOR_DB - 20)
        s.loud = []
        s.level = {t: KIT_RETURN_FLOOR_DB - 20 for t in FILL}
        for q in s.parts:                                              # the stem under the lanes' own hits: far below the floor
            for e in s.parts[q]["events"]:
                s.level[e[0]] = KIT_RETURN_FLOOR_DB - 15
        self.assertIsNone(s.run())

    def test_too_few_hits_in_the_lanes_or_no_stem_level(self):
        s = Song().hears("snare", FILL)
        cands = {q: {"adtof_mix": [[t, 1.0] for t in ts]} for q, ts in s.checker.items()}
        self.assertIsNone(_late_returns(s.parts, cands, s.band, [], None, HOP, PRIMARY))
        self.assertIsNone(_late_returns(s.parts, cands, s.band, [], {"bass": [PLAYING] * 400}, HOP, PRIMARY))
        few = {"snare": {"source": "muscriptor_drums", "events": [[30.0, 1.0], [31.0, 1.0]]}}
        self.assertIsNone(_late_returns(few, cands, s.band, [], {"drums": [PLAYING] * 420}, HOP, PRIMARY))


if __name__ == "__main__":
    unittest.main()
