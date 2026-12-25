"""Long-lived worker: one process, models loaded once, JSON lines in and out.

    refract worker [--device auto]

Requests, one JSON object per line on stdin (`id` is echoed on every reply):

    {"id": 1, "cmd": "analyze", "file": "C:/.../song.mp3", "slug": "song", "title": "...",
               "profile": "medium", "stages": ["beats"], "force": ["beats"] | "all", "out": "maps/song.json",
               "stop_file": "C:/.../stop-analysis", "lanes": true, "keep_stems": false}
    {"id": 2, "cmd": "run", "slug": "one", "profile": "medium", "force": ...}      a named eval track
    {"id": 3, "cmd": "assemble", "slug": "one", "profile": "medium"}
    {"id": 4, "cmd": "status", "slug": "one"}
    {"id": 5, "cmd": "models"}        which models are resident
    {"id": 6, "cmd": "release"}       free every resident model (VRAM / RAM back to the machine)
    {"id": 7, "cmd": "ping"}
    {"id": 8, "cmd": "quit"}
    {"id": 9, "cmd": "stage", "target": "<entry dir>", "stage": "structure", "device": "cpu", "env": {...}}
                                      one stage in this process (what a worker asks of its CPU lane)

Replies, one JSON object per line on stdout:

    {"id": 1, "event": "accepted", "cmd": "analyze"}
    {"id": 1, "event": "track", "plan": [{"stage": ..., "action": "cached" | "run", "lane": "gpu" | "cpu"}], ...}
    {"id": 1, "event": "stage", "stage": "beats", "status": "start" | "cached" | "ok" | "failed" | "skipped", ...}
    {"id": 1, "event": "progress", "stage": "notes_muscriptor_medium", "done": 12, "of": 46}
                                      how far a stage in hand has come, where it says (progress.py: the
                                      five-second pieces of the song MuScriptor has written); between a
                                      stage's start and its end, and only for a stage run in this process
    {"id": 1, "event": "paused", "before": "character"}      the stop file was there: what ran is cached
    {"id": 1, "event": "done", "map": ...}                    the map is written
    {"id": 1, "event": "result", ...}            what the CLI prints after a run (map path, counts)
    {"id": 1, "event": "error", "error": "..."}

Two stages at a time (`"lanes": false` asks for one after another): the stages that use the card run
in this process, where their models stay loaded from one track to the next; the stages that run on
the CPU are passed to a second worker that cannot see the card (lanes.py), started with the first of
them and kept until this worker ends. `stop_file`: once that file exists, no further stage starts.

What a stage's packages print goes to its log file, `<entry>/logs/<stage>.log`, as it does when the
stage is its own process; the `[stage] ...` lines and errors go to stderr as well. stdout carries
only protocol lines. Stages run in this process, so a hard crash inside a model (a CUDA abort) ends
the worker: the app restarts it and the cache makes the restart cheap. A Python exception inside a
stage is recorded as a failed stage, as in the subprocess mode.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from . import cache, cli, models
from .cli import assemble_track, run_stage, run_track, status, _ctx_for_target, _parse_force, _utf8_stdio
from .config import local_option, track_context, work_root
from .stages import DEFAULT_PROFILE, PROFILES, STAGE_ORDER

_cpu_lane = None      # the LaneHost, once a run has had a CPU stage


def _lanes() -> dict:
    global _cpu_lane
    if _cpu_lane is None:
        from .lanes import LaneHost
        _cpu_lane = LaneHost()
    return {"gpu": run_stage, "cpu": _cpu_lane.run}


def _close_lanes() -> None:
    global _cpu_lane
    if _cpu_lane is not None:
        _cpu_lane.close()
        _cpu_lane = None


def _stages_for(req: dict) -> tuple[list[str], dict, str]:
    profile = req.get("profile") or local_option("profile") or DEFAULT_PROFILE
    if profile not in PROFILES:
        raise ValueError(f"unknown profile {profile}; known {sorted(PROFILES)}")
    stages = req.get("stages") or PROFILES[profile]["stages"]
    unknown = [s for s in stages if s not in STAGE_ORDER]
    if unknown:
        raise ValueError(f"unknown stages {unknown}")
    env = dict(PROFILES[profile]["env"], REFRACT_PROFILE=profile)
    return stages, env, profile


def _force(req: dict) -> list[str] | None:
    f = req.get("force")
    if f is None or f is False:
        return None
    if f is True or f == "all":
        return ["all"]
    if isinstance(f, str):
        return [s.strip() for s in f.split(",") if s.strip()]   # "a,b" as the CLI takes it, not a list of letters
    return list(f)


def handle(req: dict, device: str, emit) -> dict:
    cmd = req.get("cmd")
    if cmd == "ping":
        return {"pong": True}
    if cmd == "models":
        return {"loaded": models.loaded()}
    if cmd == "release":
        return {"released": models.release_all()}
    if cmd in ("analyze", "run"):
        stages, env, profile = _stages_for(req)
        if cmd == "analyze":
            ctx = cache.open_entry(work_root(), Path(req["file"]), slug=req.get("slug"), title=req.get("title"))
        else:
            ctx = track_context(req["slug"])
        out = Path(req["out"]) if req.get("out") else None
        dev = req.get("device") or device
        return run_track(ctx, stages, dev, _force(req), env, profile,
                         in_process=True, dry_run=bool(req.get("dry_run")), emit=emit, out=out,
                         stop_file=Path(req["stop_file"]) if req.get("stop_file") else None,
                         tidy=cmd == "analyze" and not (req.get("keep_stems") or local_option("keep_stems")),
                         lanes=_lanes() if req.get("lanes", True) and dev != "cpu" else None)
    if cmd == "stage":
        rec = run_stage(_ctx_for_target(req["target"]), req["stage"], req.get("device") or device,
                        req.get("fallback_from"), req.get("env") or None)
        return {"stage": rec.get("stage"), "status": rec.get("status"), "runtime_s": rec.get("runtime_s")}
    if cmd == "assemble":
        ctx = track_context(req["slug"])
        return assemble_track(ctx, req.get("profile") or DEFAULT_PROFILE,
                              out=Path(req["out"]) if req.get("out") else None)
    if cmd == "status":
        ctx = track_context(req["slug"])
        return {"slug": ctx.slug, "source_sha256": ctx.source_sha256, "stages": cache.summary(ctx)}
    raise ValueError(f"unknown cmd {cmd!r}")


def serve(device: str = "auto") -> None:
    _utf8_stdio()
    proto = sys.stdout            # protocol lines only
    # everything the stages and model packages print: a stage's own to its log file (cli.StageRouter)
    cli.ROUTER = cli.StageRouter(sys.stderr)
    sys.stdout = sys.stderr = cli.ROUTER

    def send(obj: dict) -> None:
        proto.write(json.dumps(obj, ensure_ascii=False) + "\n")
        proto.flush()

    send({"event": "ready", "device": device, "work_root": str(work_root())})
    try:
        for line in sys.stdin:
            line = line.strip()
            if not line:
                continue
            try:
                req = json.loads(line)
            except json.JSONDecodeError as e:
                send({"event": "error", "error": f"bad JSON: {e}"})
                continue
            rid = req.get("id")
            if req.get("cmd") == "quit":
                _close_lanes()
                send({"id": rid, "event": "bye", "released": models.release_all()})
                break
            send({"id": rid, "event": "accepted", "cmd": req.get("cmd")})

            def emit(ev: dict, rid=rid) -> None:
                send(dict(ev, id=rid))

            try:
                result = handle(req, device, emit)
                send({"id": rid, "event": "result", **result})
            except (Exception, SystemExit) as e:  # noqa: BLE001  (a request that cannot be met never ends the worker)
                name = type(e).__name__
                send({"id": rid, "event": "error", "error": str(e) if name in ("RuntimeError", "SystemExit") and str(e) else f"{name}: {e}"})
    finally:
        # (stdin closed: whoever started this worker is gone, and its CPU lane goes with it)
        _close_lanes()
