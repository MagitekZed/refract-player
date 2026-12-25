"""Two stages at a time: the card's lane and the CPU's lane.

A profile's stages are a chain only on paper. Measured on the owner's machine (2026-11-14, In This
World, 243 s of music, one stage after another, each in its own process): 452 s, the card idle for
62% of them; SongFormer, which runs on the CPU because the card cannot hold it, took 138 s while the
card waited, and MuScriptor then took 121 s while the CPU waited. Nothing in the work needs that
order: a stage needs the stages `DEPENDS` names and nothing else.

`run_lanes` runs each lane's stages one at a time, in the plan's order, and starts a stage only when
every stage it depends on has finished. The stage records are the same as the chain's: a stage reads
the same inputs either way, and it is stamped with the same input stages.

`LaneHost` is the CPU lane of a long-lived worker: a second `refract worker` with the card hidden
from it, which runs one stage per request. It cannot contend for the interpreter with the stage the
worker itself is running, and a crash in it ends that stage, not the worker: the stage runs once more in a new
process (Stiff Kittens' SongFormer, 2026-11-17: an access violation once in 56 runs, the import failed for it), and
fails only where that one dies too. It is ended after a
stage that says so (`RETIRE_PROCESS`: SongFormer, whose process keeps 6.7 GiB once the stage is
over) and the next stage starts another; the lane has the time, the card's lane being the longer.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import threading
from typing import Callable

MAIN_LANE = "gpu"


def run_lanes(todo: list[str], lane: dict[str, str], depends: dict[str, tuple],
              runners: dict[str, Callable[[str], dict]],
              should_stop: Callable[[], bool] = lambda: False) -> tuple[dict[str, dict], str | None]:
    """Run the stages in `todo` (the plan's order), each on its lane (`lane[stage]`), a lane doing one
    stage at a time: the first of its stages, in that order, whose inputs are finished. A stage's
    inputs are the stages `depends` names for it that are in `todo` (the others are cached, or not part
    of the profile). `runners[name](stage)` runs one stage and returns its record; the main lane's run
    on the calling thread.

    Returns the records by stage and, when `should_stop()` came true before every stage had started,
    the first stage in the plan's order that was not started (the stages in hand finish first)."""
    missing = sorted({lane[s] for s in todo} - set(runners))
    if missing:
        raise ValueError(f"no runner for the lane(s) {missing}")
    in_plan = set(todo)
    cv = threading.Condition()
    started: set[str] = set()
    finished: set[str] = set()
    records: dict[str, dict] = {}
    stopped = [False]
    stuck = [False]

    def ready(stage: str) -> bool:
        return all(d in finished for d in depends.get(stage, ()) if d in in_plan)

    def work(name: str) -> None:
        while True:
            with cv:
                while True:
                    mine = [s for s in todo if lane[s] == name and s not in started]
                    if not mine or stopped[0] or stuck[0]:
                        return
                    if should_stop():
                        stopped[0] = True
                        cv.notify_all()
                        return
                    stage = next((s for s in mine if ready(s)), None)
                    if stage is not None:
                        started.add(stage)
                        break
                    if started == finished and not any(ready(s) for s in todo if s not in started):
                        # nothing is in hand on either lane and nothing can start: what is left waits
                        # for itself (the stages' inputs name a circle). Never with DEPENDS as it is.
                        stuck[0] = True
                        cv.notify_all()
                        return
                    cv.wait(timeout=0.5)       # (the timeout: a stop asked for while waiting is seen)
            try:
                rec = runners[name](stage)
            except BaseException as e:  # noqa: BLE001  (a runner that raises must not leave the other lane waiting)
                rec = {"stage": stage, "status": "failed", "runtime_s": None, "oom": False,
                       "error": f"{type(e).__name__}: {e}"}
            with cv:
                records[stage] = rec
                finished.add(stage)
                cv.notify_all()

    others = [threading.Thread(target=work, args=(name,), name=f"lane-{name}", daemon=True)
              for name in sorted({lane[s] for s in todo}) if name != MAIN_LANE]
    for t in others:
        t.start()
    work(MAIN_LANE)
    for t in others:
        t.join()
    if stuck[0]:
        raise RuntimeError(f"stages that can never start, each waiting for another: {[s for s in todo if s not in started]}")
    before = next((s for s in todo if s not in started), None)
    return records, before


def retires_process(stage: str) -> bool:
    """Whether the CPU lane's process is ended after this stage (the stage's module says so with
    `RETIRE_PROCESS = True`: what it leaves in the process's memory only the process ending returns)."""
    import importlib
    return bool(getattr(importlib.import_module(f"refract_analysis.stages.{stage}"), "RETIRE_PROCESS", False))


class LaneHost:
    """The CPU lane of a long-lived worker: a child `refract worker` that cannot see the card and runs
    one stage per request (`{"cmd": "stage", ...}`), started at the first stage asked of it and kept
    until `close()`, or until a stage that `retires` it has run: then it is told to quit and the next
    stage starts another. `run` has the signature of `cli.run_stage`. `command`: the program to start
    in its place (the tests' stand-in)."""

    def __init__(self, command: list[str] | None = None, retires: Callable[[str], bool] = retires_process) -> None:
        self.proc: subprocess.Popen | None = None
        self._command = command or [sys.executable, "-m", "refract_analysis.cli", "worker", "--device", "cpu"]
        self._retires = retires
        self._n = 0
        self._lock = threading.Lock()

    def _start(self) -> None:
        from .config import ANALYSIS_DIR
        env = dict(os.environ)
        env["PYTHONIOENCODING"] = "utf-8"
        env["PYTHONUTF8"] = "1"
        env["CUDA_VISIBLE_DEVICES"] = ""
        # (its stderr is this process's own: what its stages print goes where the worker's goes)
        self.proc = subprocess.Popen(self._command, cwd=str(ANALYSIS_DIR), stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                     text=True, encoding="utf-8", errors="replace", env=env)
        self._read(lambda ev: ev.get("event") == "ready")

    def _retire(self) -> None:
        """Tell the process to quit and forget it (called with the lock held): the next stage starts a
        new one at once, and this one's memory is back when it has ended."""
        proc, self.proc = self.proc, None
        if proc is not None:
            threading.Thread(target=_quit, args=(proc,), name="lane-retire", daemon=True).start()

    def _read(self, done: Callable[[dict], bool]) -> dict | None:
        """The child's protocol lines up to the one `done` accepts; None when it ended first."""
        assert self.proc is not None and self.proc.stdout is not None
        for line in self.proc.stdout:
            try:
                ev = json.loads(line)
            except json.JSONDecodeError:
                continue
            if done(ev):
                return ev
        return None

    def run(self, ctx, stage: str, device: str, fallback_from: str | None = None,
            stage_env: dict | None = None) -> dict:
        from .reads import read_json
        with self._lock:
            sj = ctx.stage_json(stage)
            for attempt in range(2):
                if sj.exists():
                    sj.unlink()
                if self.proc is None or self.proc.poll() is not None:
                    self._start()
                assert self.proc is not None and self.proc.stdin is not None
                self._n += 1
                rid = self._n
                req = {"id": rid, "cmd": "stage", "target": str(ctx.work_dir), "stage": stage, "device": "cpu",
                       "env": stage_env or {}, "fallback_from": fallback_from}
                answer = None
                try:
                    self.proc.stdin.write(json.dumps(req, ensure_ascii=False) + "\n")
                    self.proc.stdin.flush()
                    answer = self._read(lambda ev: ev.get("id") == rid and ev.get("event") in ("result", "error"))
                except OSError:
                    pass
                if answer is not None:
                    break
                code = self.proc.wait()
                _shut(self.proc)
                self.proc = None
                why = f"the CPU lane's process ended during the stage (exit {exit_text(code)})"
                if attempt == 0:
                    # a crash in the process, not the stage's own error: a new process, the stage once more
                    print(f"[{stage}] {why}; running it again in a new process", flush=True)
                    continue
                return _failed(ctx, stage, f"{why}, twice")
            assert answer is not None
            if self._retires(stage):
                self._retire()
            if answer.get("event") == "error":
                return _failed(ctx, stage, str(answer.get("error") or "the CPU lane refused the stage"))
            if sj.exists():
                try:
                    rec = read_json(sj)
                    if rec.get("stage") == stage:
                        return rec
                except json.JSONDecodeError:
                    pass
            return _failed(ctx, stage, "the CPU lane wrote no record for the stage")

    def close(self) -> None:
        with self._lock:
            proc, self.proc = self.proc, None
        if proc is not None:
            _quit(proc, wait_s=10)


def exit_text(code: int | None) -> str:
    """A process's exit code as Windows reports a crash: 3221225477 is 0xC0000005, an access violation."""
    if code is None:
        return "none"
    u = code & 0xFFFFFFFF
    if u >= 0xC0000000:
        return f"0x{u:08X}" + (", an access violation" if u == 0xC0000005 else "")
    return str(code)


def _quit(proc: subprocess.Popen, wait_s: float = 30) -> None:
    """Ask a lane's process to quit, and end it if it has not gone in time."""
    try:
        if proc.stdin is not None:
            proc.stdin.write(json.dumps({"cmd": "quit"}) + "\n")
            proc.stdin.flush()
            proc.stdin.close()
        proc.wait(timeout=wait_s)
    except (OSError, subprocess.TimeoutExpired):
        proc.kill()
    _shut(proc)


def _shut(proc: subprocess.Popen) -> None:
    for pipe in (proc.stdin, proc.stdout):
        try:
            if pipe is not None:
                pipe.close()
        except OSError:
            pass


def _failed(ctx, stage: str, error: str) -> dict:
    rec = {"stage": stage, "status": "failed", "device": "cpu", "runtime_s": None, "error": error, "oom": False}
    ctx.stage_json(stage).write_text(json.dumps(rec), encoding="utf-8")
    print(f"[{stage}] failed: {error}", flush=True)
    return rec
