"""refract command line.

  refract analyze <file> [--slug s] [--title t] [--profile medium] [--device auto|cuda|cpu]
                         [--stages a,b] [--force [all|a,b]] [--dry-run] [--in-process] [--parallel]
                         [--out maps/x.json] [--events] [--stop-file path]
      hash the file, find or create its cache entry, run the profile's stages (each in its own
      subprocess by default, so one crash never takes the run down), then assemble the map.
      --parallel runs two stages at a time: the stages that use the card on one lane, the ones that
      run on the CPU on the other (lanes.py); the records are the same.
      --events prints one `@event {json}` line per step for a program to follow (the player's import
      queue): the track and its plan, each stage's start and end, the map written. --stop-file names a
      file that, once it exists, stops the run before its next stage (what ran stays cached, no map is
      written): a pause that loses nothing.
  refract run <slug|all> [same options]          the same for the named eval tracks (tracks.local.json)
  refract assemble <slug|all> [--profile p]      rebuild maps/<slug>.json (+ .eval.json) from cached stages (the map's own profile unless given)
  refract status [slug|all]                      which stages ran, on what, how long
  refract cache list | show <slug|hash> | forget <slug|hash> --stages a,b [--stems] | adopt
                | tidy <slug|hash|all>            the separated parts of songs whose maps are made, taken off the disk
  refract worker [--device auto]                 long-lived JSON-lines worker that keeps models loaded
  refract stage <slug|entry-dir> <stage>         run one stage in this process (what the runner spawns)
  refract models [--fetch] [--json]              the models it downloads, their sizes and licences; --fetch: get them now
  refract check [--json]                         whether this computer can analyse a song, and what is in the way
"""
from __future__ import annotations

import argparse
import importlib
import json
import os
import subprocess
import sys
import threading
import time
import traceback
from datetime import datetime, timezone
from pathlib import Path

from . import cache
from .config import ANALYSIS_DIR, MAPS_DIR, TrackContext, all_slugs, local_option, track_context, work_root
from .reads import read_json
from .stages import DEFAULT_PROFILE, GPU_STAGES, PROFILES, STAGE_ORDER

Emit = "callable[[dict], None] | None"


def _resolve_device(device: str, stage: str) -> str:
    if stage not in GPU_STAGES:
        return "cpu"
    if device != "auto":
        return device
    try:
        import torch
        from .models import card_too_old
        return "cuda" if torch.cuda.is_available() and not card_too_old() else "cpu"
    except Exception:
        return "cpu"


def _is_oom(exc: BaseException) -> bool:
    from .models import is_oom
    return is_oom(exc)


def _utf8_stdio() -> None:
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass


class _env_scope:
    """Apply the profile's REFRACT_* options for the duration of an in-process stage run."""

    def __init__(self, env: dict | None):
        self.env = env or {}
        self.saved: dict = {}

    def __enter__(self):
        for k, v in self.env.items():
            self.saved[k] = os.environ.get(k)
            os.environ[k] = v
        return self

    def __exit__(self, *exc):
        for k, v in self.saved.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v


# ---------------------------------------------------------------- one stage

class StageRouter:
    """The stdout and stderr of a long-lived worker. A one-stage process has its whole output caught in
    the stage's log file by the runner that started it; a worker runs many stages, two at a time, so
    what a stage's packages print is routed by the thread that prints it: to the log file of the stage
    that thread is running (the stage's own `[stage] ...` lines and errors go on to the real stderr
    as well; a package's chatter does not, MuScriptor's hundreds of `[muscriptor] ...` lines a track
    included), and straight to the real stderr from a thread that is running none.
    Everything but writing is the real stream's (its file number, its encoding)."""

    def __init__(self, out) -> None:
        self._out = out
        self._local = threading.local()

    def __getattr__(self, name):
        return getattr(self._out, name)

    def begin(self, path: Path, stage: str) -> None:
        self._local.log = open(path, "w", encoding="utf-8", errors="replace")
        self._local.part = ""
        self._local.own = f"[{stage}]"

    def end(self) -> None:
        log = getattr(self._local, "log", None)
        self._local.log = None
        if log is not None:
            log.close()

    def write(self, s: str) -> int:
        log = getattr(self._local, "log", None)
        if log is None:
            return self._out.write(s)
        log.write(s)
        if "\n" in s:
            # a stage's log can be read while the stage runs (MuScriptor says a line for each five seconds of the
            # song it has written, and flushes nothing itself): how far a stage has come, from outside
            log.flush()
        *lines, self._local.part = (self._local.part + s).split("\n")
        self._local.part = self._local.part[-4000:]
        heard = getattr(self._local, "heard", None)
        for line in lines:
            if line.startswith(self._local.own) or "Error" in line or "error" in line[:40]:
                self._out.write(line.rstrip() + "\n")
            if heard is not None:
                try:
                    heard(line)
                except Exception:  # noqa: BLE001  (a listener's trouble is never the stage's)
                    self._local.heard = heard = None
        return len(s)

    def listen(self, heard) -> None:
        """Every whole line the stage this thread runs prints, as it is printed (None: no one listens).
        How far a stage has come is read from them (progress.py)."""
        self._local.heard = heard

    def writelines(self, lines) -> None:
        for line in lines:
            self.write(line)

    def flush(self) -> None:
        log = getattr(self._local, "log", None)
        if log is not None:
            log.flush()
        self._out.flush()


# set by `refract worker`: this process runs many stages (see run_stage)
ROUTER: StageRouter | None = None


def run_stage(ctx: TrackContext, stage: str, device: str, fallback_from: str | None = None,
              stage_env: dict | None = None) -> dict:
    """Run one stage in this process and write its record. Model packages print non-ASCII; stdio is
    made UTF-8 and lossy first."""
    _utf8_stdio()
    dev = _resolve_device(device, stage)
    if dev == "cpu" and "CUDA_VISIBLE_DEVICES" not in os.environ and "torch" not in sys.modules and ROUTER is None:
        # Hide CUDA before torch is imported anywhere in this process: libraries that pick the
        # device themselves (audio-separator) then stay on CPU. Not in a long-lived worker, where
        # the stages after this one need the card: the device argument alone steers the stages
        # there (and its CPU lane is a process that is started with the card hidden).
        os.environ["CUDA_VISIBLE_DEVICES"] = ""
    if ROUTER is not None:
        ctx.logs_dir.mkdir(parents=True, exist_ok=True)
        ROUTER.begin(ctx.logs_dir / f"{stage}{'.cpu' if fallback_from else ''}.log", stage)
    try:
        mod = importlib.import_module(f"refract_analysis.stages.{stage}")
        from .stages import SkipStage
        record = {"stage": stage, "model": getattr(mod, "MODEL", None), "stage_version": getattr(mod, "VERSION", 1),
                  "device": dev, "source_sha256": ctx.source_sha256,
                  "started_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                  "inputs": cache.input_stamps(ctx, stage)}
        if fallback_from:
            record["fallback_from_cuda"] = fallback_from
        t0 = time.perf_counter()
        with _env_scope(stage_env):
            try:
                data = mod.run(ctx, dev)
                record.update(status="ok", data=data)
            except SkipStage as e:
                record.update(status="skipped", error=str(e))
            except Exception as e:  # noqa: BLE001
                record.update(status="failed", error=f"{type(e).__name__}: {e}", traceback=traceback.format_exc()[-4000:],
                              oom=(device != "cpu" and _is_oom(e)))
        record["runtime_s"] = round(time.perf_counter() - t0, 1)
        record["finished_at"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
        ctx.stage_json(stage).write_text(json.dumps(record, ensure_ascii=False), encoding="utf-8")
        status = record["status"] + ("" if record["status"] == "ok" else f" ({record.get('error', '')[:200]})")
        print(f"[{stage}] {status} on {record['device']} in {record['runtime_s']}s", flush=True)
    finally:
        if ROUTER is not None:
            ROUTER.end()
            # a long-lived worker: what the stage no longer holds goes back now, not at the next
            # collection (a model that is not kept, the stage's own arrays; the card's cache)
            from . import models
            models.free()
    return record


def _spawn_stage(ctx: TrackContext, stage: str, device: str, fallback_from: str | None = None,
                 stage_env: dict | None = None) -> dict:
    sj = ctx.stage_json(stage)
    if sj.exists():
        sj.unlink()
    cmd = [sys.executable, "-m", "refract_analysis.cli", "stage", str(ctx.work_dir), stage, "--device", device]
    if fallback_from:
        cmd += ["--fallback-from", fallback_from]
    env = dict(os.environ)
    env["PYTHONIOENCODING"] = "utf-8"
    env["PYTHONUTF8"] = "1"
    env.update(stage_env or {})
    if device == "cpu":
        env["CUDA_VISIBLE_DEVICES"] = ""
    log_path = ctx.logs_dir / f"{stage}{'.cpu' if fallback_from else ''}.log"
    with open(log_path, "w", encoding="utf-8") as log:
        proc = subprocess.Popen(cmd, cwd=str(ANALYSIS_DIR), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                                encoding="utf-8", errors="replace", env=env)
        for line in proc.stdout:
            log.write(line)
            if line.startswith("[") or "Error" in line or "error" in line[:40]:
                print(line.rstrip(), flush=True)
        proc.wait()
    if sj.exists():
        try:
            rec = read_json(sj)
            if rec.get("stage") == stage:
                return rec
        except json.JSONDecodeError:
            pass
    rec = {"stage": stage, "status": "failed", "device": device, "runtime_s": None,
           "error": f"subprocess exit {proc.returncode}; see {log_path}", "oom": False}
    sj.write_text(json.dumps(rec), encoding="utf-8")
    print(f"[{stage}] failed: subprocess exit {proc.returncode} (log: {log_path})", flush=True)
    return rec


# ---------------------------------------------------------------- a track

def plan_track(ctx: TrackContext, stages: list[str], force: list[str] | None, stage_env: dict | None) -> list[dict]:
    """What a run would do per stage, without doing it."""
    plan = []
    for stage in stages:
        mod = importlib.import_module(f"refract_analysis.stages.{stage}")
        state, reason = cache.stage_state(ctx, stage, mod, stage_env)
        forced = force is not None and (force == ["all"] or stage in force)
        if forced:
            plan.append({"stage": stage, "action": "run", "reason": "forced"})
        elif state == "ok":
            rec = cache.stage_record(ctx, stage) or {}
            plan.append({"stage": stage, "action": "cached", "reason": f"{rec.get('runtime_s')}s on {rec.get('device')}"})
        elif state == "skipped":
            plan.append({"stage": stage, "action": "run", "reason": f"skipped last time: {reason[:80]}"})
        else:
            plan.append({"stage": stage, "action": "run", "reason": f"{state}: {reason}"[:120]})
    # the separations whose files are no longer there, where a stage that runs reads them (cache.py): made again ahead of it,
    # also where they were not asked for
    for stage in cache.parts_wanted(ctx, [p["stage"] for p in plan if p["action"] == "run"]):
        again = {"stage": stage, "action": "run", "reason": "its files were cleared, and are read again",
                 "stamp": cache.finished_at(cache.stage_record(ctx, stage))}
        at = next((i for i, p in enumerate(plan) if p["stage"] == stage), None)
        if at is not None:
            plan[at] = again
        else:
            plan.insert(next((i for i, p in enumerate(plan) if STAGE_ORDER.index(p["stage"]) > STAGE_ORDER.index(stage)), len(plan)), again)
    return plan


# how much of a stage's error is passed on: whole sentences that say what to do (fetch.py's GATED_HELP) must fit
ERROR_LENGTH = 600

# stages that need more VRAM than they can be given run on the CPU without trying the card first
# (SongFormer wants ~14 GiB: MuQ + MusicFM + its own weights; the owner's card has 12)
VRAM_NEEDS_GIB = {"structure": 14.0}


def lane_of(stage: str, device: str) -> str:
    """The lane a stage runs on when two run at a time (lanes.py): the card's, or the CPU's for a stage
    that does not use the card, or cannot (the run is on the CPU; the card is smaller than the stage)."""
    from . import models
    if stage not in GPU_STAGES or device == "cpu" or models.card_too_old():
        return "cpu"
    need = VRAM_NEEDS_GIB.get(stage)
    if need:
        if models.total_vram_gib() < need:
            return "cpu"
    return "gpu"


def _run_one(ctx: TrackContext, p: dict, device: str, runner, in_process: bool, stage_env: dict | None, emit,
             cpu_runner=None) -> dict:
    """One stage of the plan that is not cached: its start and end as events, the card's budget (a stage
    the card cannot hold goes to the CPU), one more try on the CPU after an out-of-memory failure.
    `runner` has the signature of `run_stage`; `in_process`: it runs in this process, so this process's
    loaded models are the ones to make room among. `cpu_runner`: who runs that one more try, where it is not
    `runner` (the CPU's lane, whose process cannot see the card: the separator takes the card wherever it sees one,
    whatever device it is asked for)."""
    stage = p["stage"]
    if p["reason"] != "forced" and not p["reason"].startswith("missing"):
        print(f"[{stage}] {p['reason']}; running", flush=True)
    if emit:
        emit({"event": "stage", "stage": stage, "status": "start", "reason": p["reason"]})
    from . import models
    dev = device
    need = VRAM_NEEDS_GIB.get(stage)
    if dev != "cpu" and need and models.free_vram_gib() < need:
        # a stage the card cannot hold goes straight to the CPU: a predictable out-of-memory
        # poisons the CUDA context for every later stage in the same process
        if in_process:
            models.release_all()
        if models.free_vram_gib() < need:
            print(f"[{stage}] needs ~{need:.0f} GiB of VRAM, {models.free_vram_gib():.1f} free; running on CPU", flush=True)
            dev = "cpu"
    # how far the stage has come, read from what it prints as it runs in this process (progress.py): an event
    # for each piece of the song it finishes, which the player's queue paces its bar and its wait by
    listening = bool(emit) and in_process and ROUTER is not None
    if listening:
        from .progress import Pieces
        pieces = Pieces()

        def heard(line: str) -> None:
            at = pieces.hear(line)
            if at:
                emit({"event": "progress", "stage": stage, "done": at[0], "of": at[1]})
        ROUTER.listen(heard)
    try:
        record = runner(ctx, stage, dev, stage_env=stage_env, fallback_from=("vram budget" if dev != device else None))
        if record.get("status") == "failed" and record.get("oom") and dev != "cpu":
            print(f"[{stage}] CUDA failed ({record.get('error', '')[:120]}); re-running on CPU", flush=True)
            if in_process:
                models.release_all()
            record = (cpu_runner or runner)(ctx, stage, "cpu", fallback_from=record.get("error", "")[:300], stage_env=stage_env)
    finally:
        if listening:
            ROUTER.listen(None)
    if p.get("stamp"):
        cache.keep_stamp(ctx, stage, p["stamp"])
    if in_process and models.ensure_room():
        print(f"[{stage}] registry released its models: VRAM below the {models.BUDGET_FREE_GIB:.0f} GiB budget", flush=True)
    if emit:
        emit({"event": "stage", "stage": stage, "status": record.get("status"), "device": record.get("device"),
              "runtime_s": record.get("runtime_s"), "error": (record.get("error") or "")[:ERROR_LENGTH] or None})
    return record


def run_track(ctx: TrackContext, stages: list[str], device: str, force: list[str] | None, stage_env: dict | None,
              profile: str, in_process: bool = False, dry_run: bool = False, emit=None, out: Path | None = None,
              stop_file: Path | None = None, lanes: dict | None = None, tidy: bool = False) -> dict:
    """Run the stages a profile asks for (those the cache cannot answer), then assemble. `tidy`: with every
    stage done and the map written, the song's stems go (cache.tidy; never an eval track's). `stop_file`:
    once that file exists the run stops before its next stage, with what ran cached and no map written.
    `lanes`: run two stages at a time (lanes.py), `{"gpu": runner, "cpu": runner}`, each with the
    signature of `run_stage`; the card's lane is the one `in_process` speaks of. Without it the stages
    run one after another, as they always did."""
    t_run0 = time.perf_counter()
    print(f"=== {ctx.slug}: {ctx.title}  [{ctx.source_sha256[:12] if ctx.source_sha256 else '?'}]  {ctx.work_dir}", flush=True)
    plan = plan_track(ctx, stages, force, stage_env)
    lane = {p["stage"]: lane_of(p["stage"], device) for p in plan} if lanes and not dry_run else {}
    if emit:
        if lanes:
            # (two lanes may speak at once)
            lock, send = threading.Lock(), emit

            def emit(ev: dict) -> None:
                with lock:
                    send(ev)
        emit({"event": "track", "slug": ctx.slug, "title": ctx.title, "source_sha256": ctx.source_sha256,
              "work_dir": str(ctx.work_dir), "profile": profile,
              "plan": [{"stage": p["stage"], "action": p["action"], **({"lane": lane[p["stage"]]} if lane else {})}
                       for p in plan]})
    if dry_run:
        for p in plan:
            print(f"  {p['stage']:24s} {p['action']:7s} {p['reason']}")
        return {"plan": plan}
    records = {}
    paused_before = None
    failed_first: dict[str, str] = {}
    if lanes:
        from .lanes import MAIN_LANE, run_lanes
        from .stages import DEPENDS
        for p in plan:
            if p["action"] == "cached":
                print(f"[{p['stage']}] cached ok ({p['reason']})", flush=True)
                if emit:
                    emit({"event": "stage", "stage": p["stage"], "status": "cached"})
        by_stage = {p["stage"]: p for p in plan}

        def unread() -> bool:
            # (the song itself could not be decoded: nothing after it can run)
            return "error" in failed_first

        def on(name: str):
            def one(stage: str) -> dict:
                rec = run_it(name, stage)
                if stage == "prepare" and rec.get("status") == "failed":
                    failed_first["error"] = rec.get("error") or "the song could not be read"
                return rec
            return one

        def run_it(name: str, stage: str) -> dict:
            return _run_one(ctx, by_stage[stage], device, lanes[name], in_process and name == MAIN_LANE,
                                          stage_env, emit, cpu_runner=lanes["cpu"])
        records, paused_before = run_lanes([p["stage"] for p in plan if p["action"] != "cached"], lane, DEPENDS,
                                           {name: on(name) for name in lanes},
                                           should_stop=lambda: unread() or (stop_file is not None and stop_file.exists()))
    else:
        for p in plan:
            stage = p["stage"]
            if stop_file is not None and p["action"] != "cached" and stop_file.exists():
                paused_before = stage
                break
            if p["action"] == "cached":
                print(f"[{stage}] cached ok ({p['reason']})", flush=True)
                if emit:
                    emit({"event": "stage", "stage": stage, "status": "cached"})
                continue
            records[stage] = _run_one(ctx, p, device, run_stage if in_process else _spawn_stage, in_process, stage_env, emit)
            if stage == "prepare" and records[stage].get("status") == "failed":
                failed_first["error"] = records[stage].get("error") or "the song could not be read"
                break
    if failed_first:
        raise RuntimeError(failed_first["error"].removeprefix("RuntimeError: "))
    if paused_before is not None:
        print(f"=== {ctx.slug}: stopped before {paused_before} (the stop file {stop_file} exists); what ran is cached", flush=True)
        if emit:
            emit({"event": "paused", "slug": ctx.slug, "before": paused_before})
        return {"paused": True, "before": paused_before, "slug": ctx.slug}
    result = assemble_track(ctx, profile, out=out)
    result["records"] = {k: v.get("status") for k, v in records.items()}
    if tidy and "failed" not in result["records"].values() and cache.may_tidy(ctx):
        freed = cache.tidy(ctx)
        if freed:
            print(f"=== {ctx.slug}: its parts cleared, {freed / 1e6:.0f} MB", flush=True)
    result["wall_s"] = round(time.perf_counter() - t_run0, 1)
    print(f"=== {ctx.slug}: run finished in {result['wall_s']:.0f}s wall clock", flush=True)
    if emit:
        emit({"event": "done", "slug": ctx.slug, "map": result.get("map"), "records": result["records"], "wall_s": result["wall_s"]})
    return result


def _map_profile(ctx: TrackContext) -> str:
    """The profile the track's existing map was built with (a profile's source rules only read the
    stages it names, so re-assembling a lean track as medium silently drops its MuScriptor lanes);
    the default profile when there is no map yet."""
    from .songmap import map_path
    p = map_path(ctx)
    if p.exists():
        try:
            prof = read_json(p).get("track", {}).get("analysis_profile")
            if prof in PROFILES:
                return prof
        except (OSError, ValueError):
            pass
    return DEFAULT_PROFILE


def assemble_track(ctx: TrackContext, profile: str = DEFAULT_PROFILE, out: Path | None = None) -> dict:
    from .songmap import assemble, write_eval, write_map
    m, ev = assemble(ctx, profile)
    map_path = write_map(ctx, m, out)
    eval_path = write_eval(ctx, ev, out)
    n_parts = {k: (len(v.get("events") or v.get("notes") or [])) for k, v in m["parts"].items()}
    print(f"[assemble] {map_path} ({map_path.stat().st_size // 1024} KB) + {eval_path.name} ({eval_path.stat().st_size // 1024} KB): "
          f"{len(m['grid']['bars'])} bars, {len(m['structure']['sections'])} sections, parts {n_parts}, "
          f"{len(m['moments'])} moments, profile {profile}", flush=True)
    return {"map": str(map_path), "eval": str(eval_path), "slug": ctx.slug, "profile": profile,
            "bars": len(m["grid"]["bars"]), "sections": len(m["structure"]["sections"]), "parts": n_parts,
            "moments": len(m["moments"]), "source_sha256": ctx.source_sha256}


def status(ctxs: list[TrackContext]) -> None:
    for ctx in ctxs:
        print(f"=== {ctx.slug}  [{(ctx.source_sha256 or '?')[:12]}]  {ctx.work_dir}")
        for stage in STAGE_ORDER:
            sj = ctx.stage_json(stage)
            if not sj.exists():
                print(f"  {stage:24s} -")
                continue
            d = read_json(sj)
            extra = f" fallback({d['fallback_from_cuda'][:60]})" if d.get("fallback_from_cuda") else ""
            err = f" {d.get('error', '')[:100]}" if d.get("status") != "ok" else ""
            print(f"  {stage:24s} {str(d.get('status')):7s} {str(d.get('device')):5s} {str(d.get('runtime_s')):>8s}s{extra}{err}")


# ---------------------------------------------------------------- contexts from arguments

def _ctx_for_target(target: str) -> TrackContext:
    """A slug from tracks.local.json, or a cache entry directory (what the stage subprocess gets)."""
    p = Path(target)
    if p.is_dir() and (p / "track.json").exists():
        root = p.parent
        e = cache.find(root, p.name)
        if e:
            return cache.context_for_entry(root, e)
    return track_context(target)


def _ctxs_for_slugs(slug: str) -> list[TrackContext]:
    return [track_context(s) for s in (all_slugs() if slug == "all" else [slug])]


def _parse_force(value) -> list[str] | None:
    if value is None:
        return None
    if value in ("all", ""):
        return ["all"]
    return [s.strip() for s in value.split(",") if s.strip()]


def _stage_list(a) -> tuple[list[str], dict]:
    profile = PROFILES[a.profile]
    stages = a.stages.split(",") if a.stages else profile["stages"]
    unknown = [s for s in stages if s not in STAGE_ORDER]
    if unknown:
        sys.exit(f"unknown stages {unknown}; known: {STAGE_ORDER}")
    return stages, dict(profile["env"], REFRACT_PROFILE=a.profile)


def cmd_cache(a) -> None:
    root = work_root()
    if a.action == "list":
        for e in cache.entries(root):
            ctx = cache.context_for_entry(root, e)
            s = cache.summary(ctx)
            ok = sum(1 for v in s.values() if v and v["status"] == "ok")
            print(f"  {e['slug']:26s} {e['source_sha256'][:12]}  {ok:2d}/{len(STAGE_ORDER)} stages ok  {e['dir']}")
    elif a.action == "adopt":
        before = {e["dir"] for e in cache.entries(root) if not e.get("adopted")}
        after = cache.entries(root)
        print(f"  {len(after)} entries under {root}; {sum(1 for e in after if e.get('adopted'))} adopted from pilot-era records")
    elif a.action == "tidy":
        # (every song's, or one's: only where all that reads the parts has run)
        if not a.key:
            sys.exit("cache tidy needs a slug or hash, or all")
        found = cache.entries(root) if a.key == "all" else [e for e in [cache.find(root, a.key)] if e]
        if not found:
            sys.exit(f"no cache entry for {a.key}")
        total = n = 0
        for e in found:
            ctx = cache.context_for_entry(root, e)
            if not cache.may_tidy(ctx) or not cache.read_through(ctx):
                continue
            freed = cache.tidy(ctx)
            n, total = n + (freed > 0), total + freed
        print(f"  the parts of {n} songs cleared, {total / 1e9:.1f} GB")
    elif a.action in ("show", "forget"):
        if not a.key:
            sys.exit("cache show|forget needs a slug or hash")
        e = cache.find(root, a.key)
        if not e:
            sys.exit(f"no cache entry for {a.key}")
        ctx = cache.context_for_entry(root, e)
        if a.action == "show":
            print(json.dumps({k: (str(v) if isinstance(v, Path) else v) for k, v in e.items()}, indent=2))
            status([ctx])
        else:
            stages = _parse_force(a.stages) or []
            if stages == ["all"]:
                stages = list(STAGE_ORDER)
            gone = cache.forget(ctx, stages, stems=a.stems)
            print(f"  forgot {gone or 'nothing'} for {e['slug']}" + (" (stems removed too)" if a.stems else ""))


def main(argv=None) -> None:
    _utf8_stdio()
    ap = argparse.ArgumentParser(prog="refract", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)

    def run_opts(p):
        p.add_argument("--profile", default=None, choices=sorted(PROFILES),
                       help=f"which stages to run and which sources the map uses (default: the local configuration's, else {DEFAULT_PROFILE})")
        p.add_argument("--stages", help="comma list overriding the profile's stage list (its options still apply)")
        p.add_argument("--device", default="auto")
        p.add_argument("--force", nargs="?", const="all", default=None, help="re-run every stage, or only the comma list given")
        p.add_argument("--dry-run", action="store_true", help="print what would run (cached / run and why) and stop")
        p.add_argument("--in-process", action="store_true", help="run stages in this process (models stay loaded between stages)")
        p.add_argument("--parallel", action="store_true", help="two stages at a time: the card's lane and the CPU's lane")
        p.add_argument("--events", action="store_true", help="print one `@event {json}` line per step (the track and its plan, each stage, the map written)")
        p.add_argument("--keep-stems", action="store_true", help="leave the song's separated parts on the disk once its map is written")
        p.add_argument("--stop-file", help="a file that, once it exists, stops the run before its next stage (what ran stays cached)")

    p = sub.add_parser("analyze", help="analyse one audio file"); p.add_argument("file")
    p.add_argument("--slug"); p.add_argument("--title"); p.add_argument("--out", help="map path (default maps/<slug>.json)")
    run_opts(p)
    p = sub.add_parser("run", help="analyse the named eval tracks"); p.add_argument("slug"); run_opts(p)
    p = sub.add_parser("stage"); p.add_argument("target"); p.add_argument("stage"); p.add_argument("--device", default="auto")
    p.add_argument("--fallback-from", default=None)
    p = sub.add_parser("assemble"); p.add_argument("slug")
    p.add_argument("--profile", default=None, choices=sorted(PROFILES),
                   help="default: the profile the track's existing map was built with, else " + DEFAULT_PROFILE)
    p.add_argument("--out")
    p = sub.add_parser("status"); p.add_argument("slug", nargs="?", default="all")
    p = sub.add_parser("cache"); p.add_argument("action", choices=["list", "show", "forget", "adopt", "tidy"]); p.add_argument("key", nargs="?")
    p.add_argument("--stages", help="for forget: comma list or all"); p.add_argument("--stems", action="store_true")
    p = sub.add_parser("worker", help="JSON-lines worker on stdin/stdout; models stay loaded"); p.add_argument("--device", default="auto")
    p = sub.add_parser("models", help="the models the analysis downloads"); p.add_argument("--fetch", action="store_true", help="download what is not here yet")
    p.add_argument("--json", action="store_true")
    p = sub.add_parser("check", help="whether this computer can analyse a song"); p.add_argument("--json", action="store_true")
    a = ap.parse_args(argv)

    if a.cmd in ("models", "check"):
        from . import fetch
        sys.exit(fetch.cmd_models(a.fetch, a.json) if a.cmd == "models" else fetch.cmd_check(a.json))
    if a.cmd in ("analyze", "run"):
        a.profile = a.profile or local_option("profile") or DEFAULT_PROFILE
        if a.profile not in PROFILES:
            sys.exit(f"unknown profile {a.profile} in the local configuration; known: {', '.join(sorted(PROFILES))}")
        stages, env = _stage_list(a)
        print(f"profile {a.profile}: {len(stages)} stages" + (f", options {PROFILES[a.profile]['env']}" if PROFILES[a.profile]["env"] else ""), flush=True)
        if a.cmd == "analyze":
            ctxs = [cache.open_entry(work_root(), Path(a.file), slug=a.slug, title=a.title)]
            out = Path(a.out) if a.out else None
        else:
            ctxs = _ctxs_for_slugs(a.slug)
            out = None
        emit = (lambda ev: print("@event " + json.dumps(ev, ensure_ascii=False), flush=True)) if a.events else None
        stop_file = Path(a.stop_file) if a.stop_file else None
        lanes, host = None, None
        if a.parallel and a.in_process:
            from .lanes import LaneHost
            host = LaneHost()
            lanes = {"gpu": run_stage, "cpu": host.run}
        elif a.parallel:
            lanes = {"gpu": _spawn_stage, "cpu": _spawn_stage}
        try:
            for ctx in ctxs:
                run_track(ctx, stages, a.device, _parse_force(a.force), env, a.profile, in_process=a.in_process,
                          dry_run=a.dry_run, emit=emit, out=out, stop_file=stop_file, lanes=lanes,
                          tidy=a.cmd == "analyze" and not (a.keep_stems or local_option("keep_stems")))
        finally:
            if host is not None:
                host.close()
    elif a.cmd == "stage":
        run_stage(_ctx_for_target(a.target), a.stage, a.device, a.fallback_from)
    elif a.cmd == "assemble":
        for ctx in _ctxs_for_slugs(a.slug):
            assemble_track(ctx, a.profile or _map_profile(ctx), out=Path(a.out) if a.out else None)
    elif a.cmd == "status":
        status(_ctxs_for_slugs(a.slug))
    elif a.cmd == "cache":
        cmd_cache(a)
    elif a.cmd == "worker":
        from .worker import serve
        serve(device=a.device)


if __name__ == "__main__":
    main()
