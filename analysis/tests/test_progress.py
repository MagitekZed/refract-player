"""How far a stage has come, read from what it prints (progress.py), and the events a worker sends of it.

    cd analysis && uv run python -m unittest discover -s tests -v

No model runs here: the stage is a stand-in that prints what MuScriptor prints.
"""
from __future__ import annotations

import io
import tempfile
import threading
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from refract_analysis import cli
from refract_analysis.progress import Pieces

# what MuScriptor 0.4.0 prints for a song of four pieces (its lines, the times shortened)
SAID = [
    "[muscriptor] load audio: 0.09s",
    "[muscriptor] audio: 17.3s → 4 chunk(s) of 5.0s",
    "[muscriptor] build conditions: 0.00s",
    "[muscriptor] mel-spec (1 × 80000 samples): 0.003s",
    "[muscriptor] encode conditions (total): 0.032s",
    "[muscriptor] mel-spec (1 × 80000 samples): 0.000s",
    "[muscriptor] encode conditions (total): 0.001s",
    "[muscriptor] mel-spec (1 × 80000 samples): 0.000s",
    "[muscriptor] encode conditions (total): 0.001s",
    "[muscriptor] mel-spec (1 × 36800 samples): 0.000s",
    "[muscriptor] encode conditions (total): 0.001s",
    "[muscriptor] generate total: 9.10s",
    "[muscriptor] transcribe total: 9.20s (17.3s audio)",
]


class Heard(unittest.TestCase):
    def test_a_piece_begun_is_the_one_before_it_finished(self):
        p = Pieces()
        got = [p.hear(line) for line in SAID]
        self.assertEqual([g for g in got if g], [(0, 4), (1, 4), (2, 4), (3, 4), (4, 4)])
        self.assertEqual(got[1], (0, 4), "how many pieces there are, with none finished")
        self.assertIsNone(got[3], "the first piece begun finishes none")
        self.assertEqual(got[5], (1, 4), "the second begun: the first is finished")
        self.assertEqual(got[11], (4, 4), "the last is finished when the stage says its total")
        self.assertIsNone(got[12])

    def test_lines_that_are_not_its_say_nothing(self):
        p = Pieces()
        for line in ("loading the model", " 50%|#####     |", "[notes_muscriptor_medium] ok on cuda in 9.3s",
                     "[muscriptor] mel-spec (1 × 80000 samples): 0.003s"):
            self.assertIsNone(p.hear(line), "a piece before the song's count is not counted")
        self.assertEqual(p.hear(SAID[1]), (0, 4))

    def test_never_more_than_there_are_and_nothing_after_the_end(self):
        p = Pieces()
        p.hear(SAID[1])
        seen = [p.hear(SAID[3]) for _ in range(9)]
        self.assertEqual([s for s in seen if s], [(1, 4), (2, 4), (3, 4)], "a piece too many is not a fifth of four")
        self.assertEqual(p.hear(SAID[11]), (4, 4))
        self.assertIsNone(p.hear(SAID[3]), "after the end")
        # an end that comes early (fewer pieces begun than the song was said to have) is still the end
        q = Pieces()
        q.hear(SAID[1])
        q.hear(SAID[3])
        self.assertEqual(q.hear(SAID[11]), (4, 4))
        self.assertIsNone(q.hear(SAID[3]), "a piece after the end does not take the count back")
        self.assertIsNone(q.hear(SAID[3]))

    def test_a_stage_run_again_starts_again(self):
        p = Pieces()
        for line in SAID[:6]:
            p.hear(line)
        self.assertEqual(p.hear("[muscriptor] audio: 17.3s → 4 chunk(s) of 5.0s"), (0, 4), "the run on the CPU after the card failed")
        self.assertIsNone(p.hear(SAID[3]))
        self.assertEqual(p.hear(SAID[3]), (1, 4))


class Sent(unittest.TestCase):
    """cli._run_one, as a worker runs a stage: the stage's own lines become `progress` events between its
    start and its end."""

    def setUp(self):
        self.addCleanup(setattr, cli, "ROUTER", cli.ROUTER)
        self.shown = io.StringIO()
        cli.ROUTER = cli.StageRouter(self.shown)
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.events: list[dict] = []

    def runner(self, said: list[str], beside=None):
        def run(ctx, stage, device, stage_env=None, fallback_from=None):
            cli.ROUTER.begin(Path(self.dir.name) / f"{stage}.log", stage)
            try:
                for line in said:
                    cli.ROUTER.write(line + "\n")
                    if beside:
                        beside()
            finally:
                cli.ROUTER.end()
            return {"stage": stage, "status": "ok", "device": device, "runtime_s": 9.3}
        return run

    def one(self, runner, in_process=True, emit=True):
        p = {"stage": "notes_muscriptor_medium", "action": "run", "reason": "missing"}
        with mock.patch("refract_analysis.models.free_vram_gib", return_value=12.0), \
                mock.patch("refract_analysis.models.ensure_room", return_value=False):
            return cli._run_one(SimpleNamespace(), p, "cuda", runner, in_process, None, self.events.append if emit else None)

    def test_a_stage_in_this_process_says_each_piece_it_finishes(self):
        self.one(self.runner(SAID))
        kinds = [(e["event"], e.get("status"), e.get("done"), e.get("of")) for e in self.events]
        self.assertEqual(kinds, [("stage", "start", None, None), ("progress", None, 0, 4), ("progress", None, 1, 4),
                                 ("progress", None, 2, 4), ("progress", None, 3, 4), ("progress", None, 4, 4),
                                 ("stage", "ok", None, None)])
        self.assertTrue(all(e["stage"] == "notes_muscriptor_medium" for e in self.events))
        self.assertNotIn("mel-spec", self.shown.getvalue(), "the package's chatter still goes to the log alone")

    def test_the_other_lanes_words_are_not_this_stages(self):
        def other_lane():
            # a stage of its own on another thread, writing a longer song into its own log
            def other():
                cli.ROUTER.begin(Path(self.dir.name) / "other.log", "other")
                cli.ROUTER.write("[muscriptor] audio: 500.0s → 100 chunk(s) of 5.0s\n")
                cli.ROUTER.write("[muscriptor] mel-spec (1 × 80000 samples): 0.003s\n")
                cli.ROUTER.end()
            t = threading.Thread(target=other)
            t.start()
            t.join()
        self.one(self.runner(SAID, beside=other_lane))
        self.assertEqual([(e["done"], e["of"]) for e in self.events if e["event"] == "progress"],
                         [(0, 4), (1, 4), (2, 4), (3, 4), (4, 4)], "this stage's own pieces, of its own song")

    def test_no_one_listens_after_the_stage_or_to_a_stage_run_elsewhere(self):
        self.one(self.runner(SAID))
        n = len(self.events)
        # the next stage on this thread prints the same lines with no one having asked
        cli.ROUTER.begin(Path(self.dir.name) / "later.log", "later")
        for line in SAID:
            cli.ROUTER.write(line + "\n")
        cli.ROUTER.end()
        self.assertEqual(len(self.events), n, "the listener is taken off when the stage ends")
        # a stage run by another process (the CPU lane) or with no one to tell: nothing is listened for
        self.events.clear()
        self.one(self.runner(SAID), in_process=False)
        self.assertEqual([e["event"] for e in self.events], ["stage", "stage"])
        self.one(self.runner(SAID), emit=False)

    def test_a_listener_that_breaks_does_not_break_the_stage(self):
        def emit(ev):
            if ev["event"] == "progress":
                raise RuntimeError("the pipe is gone")
            self.events.append(ev)
        p = {"stage": "notes_muscriptor_medium", "action": "run", "reason": "missing"}
        with mock.patch("refract_analysis.models.free_vram_gib", return_value=12.0), \
                mock.patch("refract_analysis.models.ensure_room", return_value=False):
            try:
                rec = cli._run_one(SimpleNamespace(), p, "cuda", self.runner(SAID), True, None, emit)
            except RuntimeError as e:
                self.fail(f"the listener's trouble ended the stage: {e}")
        self.assertEqual(rec["status"], "ok")
        self.assertEqual([e["status"] for e in self.events], ["start", "ok"])
        self.assertIn("generate total", (Path(self.dir.name) / "notes_muscriptor_medium.log").read_text(encoding="utf-8"),
                      "the stage's log is whole")


if __name__ == "__main__":
    unittest.main()
