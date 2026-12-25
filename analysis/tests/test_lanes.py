"""Two stages at a time (lanes.py), and what a long-lived worker does with what its stages print.

    cd analysis && uv run python -m unittest discover -s tests -v

No model runs here: the stages are stand-ins that note when they start and end.
"""
from __future__ import annotations

import io
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

from refract_analysis import cli, lanes
from refract_analysis.stages import DEPENDS, GPU_STAGES, PROFILES

CALLER = "the-caller"


def run_lanes(*args, **kwargs):
    """lanes.run_lanes from a thread of its own, so that a run that never returns is a failed test and not a hung one."""
    box: dict = {}

    def go() -> None:
        try:
            box["out"] = lanes.run_lanes(*args, **kwargs)
        except BaseException as e:  # noqa: BLE001
            box["err"] = e
    t = threading.Thread(target=go, name=CALLER, daemon=True)
    t.start()
    t.join(8)
    if t.is_alive():
        raise AssertionError("run_lanes did not return in 8 s: a lane is waiting for ever")
    if "err" in box:
        raise box["err"]
    return box["out"]


class Clock:
    """Stand-in runners: each stage takes `took[stage]` (0.05 s unless named) and its span is kept."""

    def __init__(self, took: dict[str, float] | None = None, fail: set[str] | None = None) -> None:
        self.took = took or {}
        self.fail = fail or set()
        self.spans: dict[str, tuple[float, float]] = {}
        self.thread: dict[str, str] = {}
        self._lock = threading.Lock()

    def run(self, stage: str) -> dict:
        a = time.perf_counter()
        time.sleep(self.took.get(stage, 0.05))
        if stage in self.fail:
            raise RuntimeError(f"{stage} blew up")
        with self._lock:
            self.spans[stage] = (a, time.perf_counter())
            self.thread[stage] = threading.current_thread().name
        return {"stage": stage, "status": "ok"}

    def before(self, a: str, b: str) -> bool:
        return self.spans[a][1] <= self.spans[b][0]

    def overlap(self, a: str, b: str) -> bool:
        return self.spans[a][0] < self.spans[b][1] and self.spans[b][0] < self.spans[a][1]


def medium():
    todo = list(PROFILES["medium"]["stages"])
    # the card's lane, as on a 12 GiB card: SongFormer (14 GiB) is the CPU's
    lane = {s: ("gpu" if s in GPU_STAGES and s != "structure" else "cpu") for s in todo}
    return todo, lane


class RunLanes(unittest.TestCase):
    def test_the_medium_profile_two_at_a_time(self):
        todo, lane = medium()
        c = Clock({"structure": 0.4, "notes_muscriptor_medium": 0.4, "separate4": 0.1})
        t0 = time.perf_counter()
        records, before = run_lanes(todo, lane, DEPENDS, {"gpu": c.run, "cpu": c.run})
        wall = time.perf_counter() - t0
        self.assertIsNone(before)
        self.assertEqual(sorted(records), sorted(todo), "every stage ran, once")
        self.assertTrue(all(r["status"] == "ok" for r in records.values()))
        # a stage starts only when the stages it reads have finished
        for stage in todo:
            for dep in DEPENDS[stage]:
                if dep in todo:
                    self.assertTrue(c.before(dep, stage), f"{stage} started before {dep} had finished")
        # ... and the two long ones ran at the same time, which is the point
        self.assertTrue(c.overlap("structure", "notes_muscriptor_medium"), "SongFormer and MuScriptor one after the other")
        one_after_another = sum(c.took.get(s, 0.05) for s in todo)
        self.assertLess(wall, 0.8 * one_after_another, f"{wall:.2f} s against {one_after_another:.2f} s in a chain")
        # a lane does one stage at a time, in the plan's order where the inputs allow
        for name in ("gpu", "cpu"):
            mine = sorted((s for s in todo if lane[s] == name), key=lambda s: c.spans[s][0])
            for a, b in zip(mine, mine[1:]):
                self.assertTrue(c.before(a, b), f"{a} and {b} overlap on the {name} lane")
        self.assertEqual([s for s in todo if lane[s] == "gpu" and s != "character"],
                         sorted((s for s in todo if lane[s] == "gpu" and s != "character"), key=lambda s: c.spans[s][0]))
        # the card's lane is the calling thread: the models loaded in this process are used from one thread
        self.assertEqual({c.thread[s] for s in todo if lane[s] == "gpu"}, {CALLER})
        self.assertNotIn(CALLER, {c.thread[s] for s in todo if lane[s] == "cpu"})

    def test_a_stage_waits_for_the_other_lane(self):
        # character reads the sections: it must not start while SongFormer is still running, however idle the card is
        todo, lane = ["structure", "beats", "character"], {"structure": "cpu", "beats": "gpu", "character": "gpu"}
        c = Clock({"structure": 0.5})
        run_lanes(todo, lane, DEPENDS, {"gpu": c.run, "cpu": c.run})
        self.assertTrue(c.before("structure", "character"))
        self.assertTrue(c.overlap("structure", "beats"))

    def test_inputs_outside_the_plan_are_done(self):
        # prepare, separate4 and beats are cached: harmony and loudness have nothing to wait for
        todo, lane = ["loudness", "harmony"], {"loudness": "cpu", "harmony": "cpu"}
        c = Clock()
        records, before = run_lanes(todo, lane, DEPENDS, {"gpu": c.run, "cpu": c.run})
        self.assertEqual(sorted(records), ["harmony", "loudness"])
        self.assertIsNone(before)

    def test_a_stop_starts_nothing_more_and_names_where_it_stopped(self):
        todo, lane = medium()
        c = Clock({"separate4": 0.3, "structure": 0.3})
        stop = threading.Event()

        def separate4(stage: str) -> dict:
            if stage == "separate4":
                stop.set()                    # the pause is asked for while separate4 and structure are in hand
            return c.run(stage)
        records, before = run_lanes(todo, lane, DEPENDS, {"gpu": separate4, "cpu": c.run}, should_stop=stop.is_set)
        self.assertIn("separate4", records, "the stage in hand finishes")
        self.assertEqual(records["separate4"]["status"], "ok")
        self.assertNotIn("notes_muscriptor_medium", records, "nothing starts after the stop")
        self.assertNotIn("character", records)
        self.assertEqual(before, next(s for s in todo if s not in records), "the first stage of the plan that did not run")
        # and a stop that comes when everything has started is no pause at all
        records, before = run_lanes(["beats"], {"beats": "gpu"}, DEPENDS, {"gpu": c.run})
        self.assertIsNone(before)

    def test_a_runner_that_raises_fails_its_stage_and_nothing_hangs(self):
        todo, lane = medium()
        c = Clock(fail={"structure"})
        records, before = run_lanes(todo, lane, DEPENDS, {"gpu": c.run, "cpu": c.run})
        self.assertEqual(records["structure"]["status"], "failed")
        self.assertIn("blew up", records["structure"]["error"])
        self.assertEqual(sorted(records), sorted(todo), "the stages after it ran all the same, as in a chain")
        self.assertIsNone(before)

    def test_stages_that_wait_for_each_other_are_an_error_and_not_a_hang(self):
        c = Clock()
        circle = {"a": ("b",), "b": ("a",), "first": ()}
        with self.assertRaises(RuntimeError) as e:
            run_lanes(["first", "a", "b"], {"first": "gpu", "a": "gpu", "b": "cpu"}, circle, {"gpu": c.run, "cpu": c.run})
        self.assertIn("'a', 'b'", str(e.exception))
        self.assertEqual(sorted(c.spans), ["first"], "what could run did")

    def test_a_lane_without_a_runner_is_refused_before_anything_runs(self):
        c = Clock()
        with self.assertRaises(ValueError):
            run_lanes(["prepare", "beats"], {"prepare": "cpu", "beats": "gpu"}, DEPENDS, {"gpu": c.run})
        self.assertEqual(c.spans, {})


class LaneOf(unittest.TestCase):
    def test_the_cards_lane_and_the_cpus(self):
        with mock.patch("refract_analysis.models.total_vram_gib", return_value=12.0):
            self.assertEqual(cli.lane_of("separate4", "auto"), "gpu")
            self.assertEqual(cli.lane_of("loudness", "auto"), "cpu", "a stage that does not use the card")
            self.assertEqual(cli.lane_of("separate4", "cpu"), "cpu", "a run on the CPU")
            self.assertEqual(cli.lane_of("structure", "auto"), "cpu", "SongFormer wants 14 GiB: a 12 GiB card cannot hold it")
        with mock.patch("refract_analysis.models.total_vram_gib", return_value=24.0):
            self.assertEqual(cli.lane_of("structure", "auto"), "gpu", "a card that can hold it runs it")


class Router(unittest.TestCase):
    def test_a_stages_output_goes_to_its_log_by_the_thread_that_prints(self):
        out = io.StringIO()
        r = cli.StageRouter(out)
        with tempfile.TemporaryDirectory() as d:
            log = Path(d) / "structure.log"
            said = threading.Event()

            def other() -> None:
                r.write("from the other lane\n")
                said.set()
            r.begin(log, "structure")
            r.write("loading the model\n 50%|#####     |\r100%|##########|\n[muscriptor] mel-spec (1 x 80000 samples): 0.001s\n")
            t = threading.Thread(target=other)
            t.start()
            t.join()
            r.write("[structure] ok on cpu in 61.0s\n")
            r.write("RuntimeError: something\n")
            r.end()
            r.write("after the stage\n")
            text = log.read_text(encoding="utf-8")
        self.assertIn("loading the model", text)
        self.assertIn("100%|", text)
        self.assertIn("[muscriptor] mel-spec", text)
        self.assertIn("[structure] ok on cpu", text)
        self.assertNotIn("from the other lane", text, "another thread's words are not this stage's")
        self.assertNotIn("after the stage", text)
        shown = out.getvalue()
        self.assertEqual(shown, "from the other lane\n[structure] ok on cpu in 61.0s\nRuntimeError: something\nafter the stage\n",
                         "the runner's own lines and errors are shown; a stage's chatter is not")
        self.assertTrue(said.is_set())

    def test_a_stages_log_can_be_read_while_the_stage_runs(self):
        r = cli.StageRouter(io.StringIO())
        with tempfile.TemporaryDirectory() as d:
            log = Path(d) / "notes_muscriptor_medium.log"
            r.begin(log, "notes_muscriptor_medium")
            try:
                r.write("[muscriptor] audio: 226.1s -> 46 chunk(s) of 5.0s\n")
                r.write("[muscriptor] mel-spec (1 x 80000 samples): 0.003s\n")
                r.write("half a line")
                # the stage is still running: its whole lines are on the disk for whoever watches it
                text = log.read_text(encoding="utf-8")
                self.assertEqual(text.count("mel-spec"), 1, "a line said is a line that can be read")
                self.assertIn("46 chunk(s)", text)
            finally:
                r.end()
            self.assertIn("half a line", log.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
