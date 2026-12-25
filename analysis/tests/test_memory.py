"""What a long-lived worker gives back between tracks: the CPU lane's process is ended after SongFormer, the two MuQ
models are not kept, and what a stage no longer holds is collected when the stage ends.

    cd analysis && uv run python -m unittest discover -s tests -v

No model runs here: the CPU lane is a stand-in process that speaks the worker's lines, the stage a stand-in module.
"""
from __future__ import annotations

import ast
import ctypes
import io
import json
import os
import sys
import tempfile
import time
import types
import unittest
from pathlib import Path
from unittest import mock

from refract_analysis import cli, lanes, models
from refract_analysis.stages import PROFILES

# `refract worker`, as far as its parent can tell: ready, then one request per line; a stage writes its record.
STAND_IN = r'''
import json, os, sys
print(json.dumps({"event": "ready"}), flush=True)
for line in sys.stdin:
    req = json.loads(line)
    if req.get("cmd") == "quit":
        print(json.dumps({"id": req.get("id"), "event": "bye"}), flush=True)
        break
    if req["stage"] == "dies":
        os._exit(7)
    if req["stage"] == "crashes_once":
        marker = os.path.join(req["target"], "crashed-once")
        if not os.path.exists(marker):
            open(marker, "w").close()
            os._exit(-1073741819 if sys.platform == "win32" else 139)
    print(json.dumps({"id": req["id"], "event": "accepted"}), flush=True)
    if req["stage"] == "refuses":
        print(json.dumps({"id": req["id"], "event": "error", "error": "ValueError: no such entry"}), flush=True)
        continue
    if req["stage"] == "forgets":
        print(json.dumps({"id": req["id"], "event": "result", "status": "ok"}), flush=True)
        continue
    rec = {"stage": req["stage"], "status": "ok", "pid": os.getpid(), "device": req["device"], "env": req.get("env"),
           "fallback_from": req.get("fallback_from"), "cuda": os.environ.get("CUDA_VISIBLE_DEVICES", "unset")}
    with open(os.path.join(req["target"], "stages", req["stage"] + ".json"), "w", encoding="utf-8") as f:
        json.dump(rec, f)
    print(json.dumps({"id": req["id"], "event": "result", "status": "ok"}), flush=True)
'''


class Ctx:
    """As much of a TrackContext as a stage runner asks of it."""

    def __init__(self, d: str) -> None:
        self.work_dir = Path(d)
        self.stages_dir = self.work_dir / "stages"
        self.logs_dir = self.work_dir / "logs"
        self.stages_dir.mkdir(parents=True)
        self.source_sha256 = "0" * 64

    def stage_json(self, stage: str) -> Path:
        return self.stages_dir / f"{stage}.json"


def alive(pid: int) -> bool:
    if sys.platform != "win32":
        try:
            os.kill(pid, 0)
            return True
        except OSError:
            return False
    k32 = ctypes.WinDLL("kernel32")
    k32.OpenProcess.restype = ctypes.c_void_p
    h = k32.OpenProcess(0x1000, False, pid)
    if not h:
        return False
    code = ctypes.c_ulong()
    k32.GetExitCodeProcess(ctypes.c_void_p(h), ctypes.byref(code))
    k32.CloseHandle(ctypes.c_void_p(h))
    return code.value == 259


def until(what, s: float = 8.0) -> bool:
    t0 = time.time()
    while time.time() - t0 < s:
        if what():
            return True
        time.sleep(0.05)
    return what()


class Lane(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        script = Path(self.tmp.name) / "stand-in.py"
        script.write_text(STAND_IN, encoding="utf-8")
        self.ctx = Ctx(os.path.join(self.tmp.name, "entry"))
        self.host = lanes.LaneHost(command=[sys.executable, str(script)], retires=lambda stage: stage == "structure")
        self.addCleanup(self.host.close)

    def test_the_lanes_process_is_kept_from_stage_to_stage_and_cannot_see_the_card(self):
        a = self.host.run(self.ctx, "prepare", "cpu", stage_env={"REFRACT_PROFILE": "medium"})
        b = self.host.run(self.ctx, "loudness", "cpu", fallback_from="vram budget")
        self.assertEqual((a["status"], b["status"]), ("ok", "ok"))
        self.assertEqual(a["pid"], b["pid"], "one process for the two")
        self.assertEqual(a["cuda"], "", "started with the card hidden")
        self.assertEqual(a["env"], {"REFRACT_PROFILE": "medium"}, "the profile's options go with the stage")
        self.assertEqual(b["fallback_from"], "vram budget")
        self.assertEqual(b["device"], "cpu")

    def test_the_process_is_ended_after_a_stage_that_retires_it(self):
        a = self.host.run(self.ctx, "prepare", "cpu")
        s = self.host.run(self.ctx, "structure", "cpu")
        self.assertEqual(s["pid"], a["pid"], "the stage itself runs in the lane's process")
        self.assertEqual(s["status"], "ok", "and its record is the stage's own")
        b = self.host.run(self.ctx, "notes_basicpitch", "cpu")
        self.assertNotEqual(b["pid"], s["pid"], "the stage after it has a new process")
        self.assertTrue(until(lambda: not alive(s["pid"])), "and the old one has ended: its memory is back")
        c = self.host.run(self.ctx, "loudness", "cpu")
        self.assertEqual(c["pid"], b["pid"], "which is kept in its turn")

    def test_a_process_that_dies_fails_its_stage_and_the_next_stage_has_another(self):
        a = self.host.run(self.ctx, "prepare", "cpu")
        self.ctx.stage_json("dies").write_text(json.dumps({"stage": "dies", "status": "ok", "stale": True}), encoding="utf-8")
        d = self.host.run(self.ctx, "dies", "cpu")
        self.assertEqual(d["status"], "failed", "not the record an earlier run left")
        self.assertIn("ended during the stage (exit 7), twice", d["error"], "it died in the new process too")
        self.assertEqual(json.loads(self.ctx.stage_json("dies").read_text(encoding="utf-8"))["status"], "failed", "the cache sees it failed")
        b = self.host.run(self.ctx, "loudness", "cpu")
        self.assertEqual(b["status"], "ok")
        self.assertNotEqual(b["pid"], a["pid"])

    def test_a_process_that_crashes_in_a_stage_runs_it_again_in_a_new_one(self):
        # Stiff Kittens' SongFormer, 2026-11-17: an access violation in the lane's process, once in 56 runs
        a = self.host.run(self.ctx, "prepare", "cpu")
        r = self.host.run(self.ctx, "crashes_once", "cpu")
        self.assertEqual(r["status"], "ok", "the stage once more, in a new process")
        self.assertNotEqual(r["pid"], a["pid"])
        self.assertEqual(json.loads(self.ctx.stage_json("crashes_once").read_text(encoding="utf-8"))["status"], "ok")
        b = self.host.run(self.ctx, "loudness", "cpu")
        self.assertEqual(b["pid"], r["pid"], "the new process is kept in its turn")

    def test_a_crash_says_so(self):
        self.assertEqual(lanes.exit_text(3221225477), "0xC0000005, an access violation")
        self.assertEqual(lanes.exit_text(-1073741819), "0xC0000005, an access violation")
        self.assertEqual(lanes.exit_text(0xC0000409), "0xC0000409")
        self.assertEqual(lanes.exit_text(7), "7")
        self.assertEqual(lanes.exit_text(None), "none")

    def test_a_stage_the_process_refuses_fails_with_what_it_said(self):
        r = self.host.run(self.ctx, "refuses", "cpu")
        self.assertEqual(r["status"], "failed")
        self.assertIn("no such entry", r["error"])

    def test_a_stage_that_leaves_no_record_fails_and_an_earlier_runs_record_is_not_taken_for_it(self):
        self.ctx.stage_json("forgets").write_text(json.dumps({"stage": "forgets", "status": "ok", "stale": True}), encoding="utf-8")
        r = self.host.run(self.ctx, "forgets", "cpu")
        self.assertEqual(r["status"], "failed")
        self.assertIn("wrote no record", r["error"])

    def test_close_ends_the_process(self):
        a = self.host.run(self.ctx, "prepare", "cpu")
        self.assertTrue(alive(a["pid"]))
        self.host.close()
        self.assertTrue(until(lambda: not alive(a["pid"])))


class WhatIsGivenBack(unittest.TestCase):
    def test_songformer_retires_the_lanes_process_and_no_other_stage_does(self):
        self.assertTrue(lanes.retires_process("structure"))
        self.assertEqual([s for s in PROFILES["medium"]["stages"] if lanes.retires_process(s)], ["structure"])

    def test_the_two_muq_models_are_not_kept(self):
        src = (Path(cli.__file__).parent / "stages" / "character.py").read_text(encoding="utf-8")
        gets = [n for n in ast.walk(ast.parse(src)) if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute)
                and n.func.attr == "get" and isinstance(n.func.value, ast.Name) and n.func.value.id == "models"]
        self.assertEqual(len(gets), 2, "MuQ-MuLan and MuQ")
        for call in gets:
            keep = [k.value for k in call.keywords if k.arg == "keep"]
            self.assertTrue(keep and isinstance(keep[0], ast.Constant) and keep[0].value is False,
                            "8.5 GiB of the worker's memory, for ten seconds of loading a track")

    def test_a_model_that_is_not_kept_is_loaded_each_time_and_one_that_is_kept_once(self):
        self.addCleanup(models.release_all)
        loads = []

        def loader():
            loads.append(1)
            return object()
        a = models.get("test:not-kept", loader, keep=False)
        b = models.get("test:not-kept", loader, keep=False)
        self.assertIsNot(a, b)
        self.assertEqual(len(loads), 2)
        self.assertNotIn("test:not-kept", models.loaded())
        c = models.get("test:kept", loader)
        self.assertIs(models.get("test:kept", loader), c)
        self.assertEqual(len(loads), 3)
        self.assertIn("test:kept", models.loaded())

    def test_freeing_does_not_bring_torch_in(self):
        # (in a process of its own: whether torch is in this one depends on what ran before)
        import subprocess
        out = subprocess.run([sys.executable, "-c", "import sys; from refract_analysis import models; models.free(); "
                              "models.release_all(); print('torch' in sys.modules)"],
                             cwd=str(Path(cli.__file__).parents[1]), capture_output=True, text=True, timeout=120)
        self.assertEqual(out.stdout.strip(), "False", f"three seconds, in a CPU lane that may never need it ({out.stderr[-300:]})")


class StageInAWorker(unittest.TestCase):
    """cli.run_stage with a stand-in stage module: what differs between a one-stage process and a long-lived worker."""

    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.ctx = Ctx(os.path.join(self.tmp.name, "entry"))
        mod = types.ModuleType("refract_analysis.stages.probe_stage")

        def run(ctx, device):
            print("a package's chatter")
            return {"device": device}
        mod.run = run
        patch = mock.patch.dict(sys.modules, {"refract_analysis.stages.probe_stage": mod})
        patch.start()
        self.addCleanup(patch.stop)
        env = mock.patch.dict(os.environ)
        env.start()
        self.addCleanup(env.stop)
        os.environ.pop("CUDA_VISIBLE_DEVICES", None)
        self.addCleanup(setattr, cli, "ROUTER", cli.ROUTER)

    def test_in_a_worker_the_stage_logs_to_its_file_frees_what_it_dropped_and_leaves_the_card_visible(self):
        if "torch" in sys.modules:
            self.skipTest("torch is already imported in this process")
        shown = io.StringIO()
        cli.ROUTER = cli.StageRouter(shown)
        with mock.patch("refract_analysis.models.free") as free, mock.patch("sys.stdout", cli.ROUTER):
            rec = cli.run_stage(self.ctx, "probe_stage", "auto")
        self.assertEqual(rec["status"], "ok")
        self.assertEqual(rec["data"], {"device": "cpu"})
        free.assert_called_once_with()
        log = (self.ctx.logs_dir / "probe_stage.log").read_text(encoding="utf-8")
        self.assertIn("a package's chatter", log)
        self.assertIn("[probe_stage] ok on cpu", log)
        self.assertEqual(shown.getvalue().strip(), f"[probe_stage] ok on cpu in {rec['runtime_s']}s", "only the stage's own line is shown")
        self.assertNotIn("CUDA_VISIBLE_DEVICES", os.environ, "the stages after this one need the card")

    def test_a_one_stage_process_hides_the_card_for_a_cpu_stage_and_frees_nothing(self):
        if "torch" in sys.modules:
            self.skipTest("torch is already imported in this process")
        cli.ROUTER = None
        with mock.patch("refract_analysis.models.free") as free, mock.patch("sys.stdout", io.StringIO()):
            rec = cli.run_stage(self.ctx, "probe_stage", "auto")
        self.assertEqual(rec["status"], "ok")
        free.assert_not_called()
        self.assertFalse((self.ctx.logs_dir / "probe_stage.log").exists(), "its runner catches its output, not the stage")
        self.assertEqual(os.environ.get("CUDA_VISIBLE_DEVICES"), "", "hidden before torch is imported")


if __name__ == "__main__":
    unittest.main()
