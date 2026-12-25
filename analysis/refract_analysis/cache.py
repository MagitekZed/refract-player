"""Content-hash cache of analysis results.

Layout under the work root (outside the repo):

    <work_root>/<entry>/track.json            slug, title, source path, source SHA-256
    <work_root>/<entry>/mix.wav               the decoded mix (one clock for every layer and the viewer)
    <work_root>/<entry>/stems/<group>/*.wav   separation outputs
    <work_root>/<entry>/stages/<stage>.json   one record per stage: status, model, device, runtime, data
    <work_root>/<entry>/logs/<stage>.log
    <work_root>/models/                       audio-separator checkpoints (or the folder the configuration names)

The key is the source file's SHA-256: the same bytes under any name or path reuse the entry, a
different master of the same song is a different entry. Entry directories are named after the slug
so the work dir stays browsable; lookup never relies on the name.

Each stage record is valid for a (source hash, model identity, stage code version, inputs) tuple.
Separation stages depend only on the decoded mix, so swapping a later model (a new MuScriptor, a
new beat tracker) never repeats the five-minute part; a stage whose inputs were re-made (new stems)
is re-run. Records written by the pilot carry no code version or input stamps and are accepted
as they are.

The stems are four fifths of an entry (four files as large as the mix) and only the analysis reads them, so
they go once a song's map is written (`tidy`; "keep_stems": true in the local configuration keeps them). The
records stand without them. A later run that has to make one of the stages that read them again makes them
again first (`parts_wanted`), and their record keeps its stamp, so the stages it does not have to make stay
good: two separations of a song are not the same to the bit, and are the same to the ear.
"""
from __future__ import annotations

import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

from .reads import read_json, sha256_file
from .config import MARKER, TrackContext, models_root, write_json_atomic

SEPARATION_STAGES = ("separate4", "separate6", "separate_vocals", "drumsep")
STEM_GROUPS = {"separate4": "htdemucs_ft", "separate6": "htdemucs_6s", "separate_vocals": "bsroformer", "drumsep": "drumsep"}


# ---------------------------------------------------------------- entries

def slugify(name: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return s or "track"


def _read_json(p: Path) -> dict | None:
    try:
        return read_json(p)
    except (OSError, json.JSONDecodeError):
        return None


def _adopt_legacy(entry_dir: Path) -> dict | None:
    """A pilot-era entry has stages/prepare.json (with the source hash) but no marker; write one."""
    prep = _read_json(entry_dir / "stages" / "prepare.json")
    if not prep or prep.get("status") != "ok":
        return None
    data = prep.get("data") or {}
    if not data.get("source_sha256"):
        return None
    marker = {"slug": entry_dir.name, "title": entry_dir.name, "source_path": data.get("source_path", ""),
              "source_sha256": data["source_sha256"],
              "created_at": prep.get("started_at") or datetime.now(timezone.utc).isoformat(timespec="seconds"),
              "adopted": True}
    write_json_atomic(entry_dir / MARKER, marker)
    return marker


def entries(root: Path) -> list[dict]:
    """Every cache entry under the root: the marker plus `dir`."""
    out = []
    if not root.exists():
        return out
    for d in sorted(root.iterdir()):
        if not d.is_dir() or d.name == "models":
            continue
        m = _read_json(d / MARKER) or _adopt_legacy(d)
        if m and m.get("source_sha256"):
            out.append(dict(m, dir=d))
    return out


def find_by_hash(root: Path, sha: str) -> dict | None:
    for e in entries(root):
        if e["source_sha256"] == sha:
            return e
    return None


def find(root: Path, key: str) -> dict | None:
    """By slug, by full hash or by a hash prefix of at least 8 characters."""
    for e in entries(root):
        if e["slug"] == key or e["dir"].name == key:
            return e
    if len(key) >= 8 and re.fullmatch(r"[0-9a-f]+", key):
        hits = [e for e in entries(root) if e["source_sha256"].startswith(key)]
        if len(hits) == 1:
            return hits[0]
    return None


def open_entry(root: Path, audio_path: Path, slug: str | None = None, title: str | None = None) -> TrackContext:
    """Find the entry for this file's content, or create one. The slug names the directory of a new
    entry (suffixed with the hash when the name is taken by other content); an existing entry keeps
    its directory and takes the slug/title given here."""
    audio_path = Path(audio_path)
    if not audio_path.exists():
        raise FileNotFoundError(f"audio file not found: {audio_path}")
    sha = sha256_file(audio_path)
    slug = slug or slugify(audio_path.stem)
    title = title or audio_path.stem
    root.mkdir(parents=True, exist_ok=True)
    hit = find_by_hash(root, sha)
    if hit:
        work_dir = hit["dir"]
    else:
        work_dir = root / slug
        if work_dir.exists() and (work_dir / MARKER).exists():
            work_dir = root / f"{slug}-{sha[:8]}"
    ctx = TrackContext(slug=slug, title=title, audio_path=audio_path, work_dir=work_dir,
                       models_dir=models_root(root), source_sha256=sha)
    ctx.ensure_dirs()
    ctx.write_marker()
    return ctx


def context_for_entry(root: Path, e: dict) -> TrackContext:
    ctx = TrackContext(slug=e["slug"], title=e.get("title") or e["slug"], audio_path=Path(e.get("source_path") or ""),
                       work_dir=e["dir"], models_dir=models_root(root), source_sha256=e["source_sha256"])
    return ctx


# ---------------------------------------------------------------- stage records

def stage_record(ctx: TrackContext, stage: str) -> dict | None:
    return _read_json(ctx.stage_json(stage))


def finished_at(rec: dict | None) -> str | None:
    if not rec:
        return None
    if rec.get("finished_at"):
        return rec["finished_at"]
    if rec.get("started_at") and rec.get("runtime_s") is not None:
        try:
            t = datetime.fromisoformat(rec["started_at"]) + timedelta(seconds=float(rec["runtime_s"]))
            return t.isoformat(timespec="seconds")
        except ValueError:
            return rec["started_at"]
    return rec.get("started_at")


def input_stamps(ctx: TrackContext, stage: str) -> dict:
    """What the stage's inputs look like now: the finish time of each stage it depends on."""
    from .stages import DEPENDS
    stamps = {}
    for dep in DEPENDS.get(stage, ()):
        stamps[dep] = finished_at(stage_record(ctx, dep))
    return stamps


def stage_state(ctx: TrackContext, stage: str, mod, env: dict | None = None) -> tuple[str, str]:
    """("ok" | "missing" | "failed" | "skipped" | "stale", reason). "ok" means the cached result stands
    for this source, model, code version and inputs; everything else means the stage should run."""
    rec = stage_record(ctx, stage)
    if rec is None:
        return "missing", "no record"
    if rec.get("stage") != stage:
        return "stale", "record names another stage"
    if rec.get("status") == "skipped":
        return "skipped", rec.get("error", "")
    if rec.get("status") != "ok":
        return "failed", rec.get("error", "")
    model_now = getattr(mod, "MODEL", None)
    if rec.get("model") != model_now:
        return "stale", f"model changed: {rec.get('model')} -> {model_now}"
    version_now = getattr(mod, "VERSION", 1)
    if "stage_version" in rec and rec["stage_version"] != version_now:
        return "stale", f"stage code version {rec['stage_version']} -> {version_now}"
    if ctx.source_sha256 and rec.get("source_sha256") and rec["source_sha256"] != ctx.source_sha256:
        return "stale", "record is for another source hash"
    if "inputs" in rec:
        now = input_stamps(ctx, stage)
        for dep, stamp in rec["inputs"].items():
            if now.get(dep) != stamp:
                return "stale", f"input {dep} was re-made"
    fn = getattr(mod, "is_stale", None)
    if fn is not None:
        import os
        saved = {k: os.environ.get(k) for k in (env or {})}
        try:
            os.environ.update(env or {})
            if fn(ctx, rec.get("data") or {}):
                return "stale", "inputs appeared since this ran"
        except Exception:  # noqa: BLE001
            pass
        finally:
            for k, v in saved.items():
                if v is None:
                    os.environ.pop(k, None)
                else:
                    os.environ[k] = v
    return "ok", ""


def forget(ctx: TrackContext, stages: list[str], stems: bool = False) -> list[str]:
    """Drop stage records (and their side files) so the next run re-makes them. Separation stems are
    kept unless `stems` is set: they are the expensive part and are keyed by the source alone."""
    import shutil
    gone = []
    for stage in stages:
        p = ctx.stage_json(stage)
        if p.exists():
            p.unlink()
            gone.append(stage)
        for side in ctx.stages_dir.glob(f"{stage}_*.npy"):
            side.unlink()
        if stems and stage in SEPARATION_STAGES:
            shutil.rmtree(ctx.stems_dir / STEM_GROUPS[stage], ignore_errors=True)
    return gone


def stems_gone(ctx: TrackContext, stage: str) -> bool:
    """Whether a separation that ran has not all of its files any more."""
    rec = stage_record(ctx, stage) if stage in SEPARATION_STAGES else None
    if not rec or rec.get("status") != "ok":
        return False
    names = ((rec.get("data") or {}).get("stems") or {}).keys()
    return any(not ctx.stem(STEM_GROUPS[stage], n).exists() for n in names)


def parts_wanted(ctx: TrackContext, to_run: list[str]) -> list[str]:
    """The separations whose files are gone and are read by a stage about to run (a stage does not always say that
    they are not there: the loudness would leave out their curves, the harmony listen to the mix)."""
    from .stages import DEPENDS, STAGE_ORDER
    wanted: set[str] = set()
    todo = list(to_run)
    while todo:
        for dep in DEPENDS.get(todo.pop(), ()):
            if dep not in wanted and dep not in to_run and stems_gone(ctx, dep):
                wanted.add(dep)
                todo.append(dep)
    return sorted(wanted, key=STAGE_ORDER.index)


def keep_stamp(ctx: TrackContext, stage: str, stamp: str | None) -> None:
    """A separation made again only for its files: its record keeps the time what was read from it knows it by."""
    rec = stage_record(ctx, stage)
    if stamp and rec and rec.get("status") == "ok":
        write_json_atomic(ctx.stage_json(stage), dict(rec, finished_at=stamp, files_made_at=rec.get("finished_at")))


def tidy(ctx: TrackContext) -> int:
    """Take the stems away, and what a separation left half done: the bytes that were freed. The mix (what the player
    plays), the records and the covers stay. A file that is open just then stays too, and goes the next time."""
    import shutil
    freed = 0
    for d in [ctx.stems_dir / g for g in STEM_GROUPS.values()] + [ctx.work_dir / "tmp_sep"]:
        if not d.is_dir():
            continue
        before = sum(p.stat().st_size for p in d.rglob("*") if p.is_file())
        shutil.rmtree(d, ignore_errors=True)
        freed += before - (sum(p.stat().st_size for p in d.rglob("*") if p.is_file()) if d.is_dir() else 0)
    return freed


def read_through(ctx: TrackContext) -> bool:
    """Whether every stage of the usual kind that reads the stems has run on this song."""
    from .stages import DEPENDS, PROFILES
    ran = {st: (stage_record(ctx, st) or {}).get("status") for st in PROFILES["dev"]["stages"]}
    return all(ran[st] == "ok" for st in ran if "separate4" in DEPENDS[st]) and ran["separate4"] == "ok"


def may_tidy(ctx: TrackContext) -> bool:
    """Not the eval tracks (the local configuration names them): their stages are made again and again."""
    from .config import load_config
    named = load_config().get("tracks") or {}
    return ctx.slug not in named and ctx.work_dir.name not in named


def summary(ctx: TrackContext) -> dict:
    """Per stage: status / device / runtime, for `refract status` and the worker."""
    from .stages import STAGE_ORDER
    out = {}
    for stage in STAGE_ORDER:
        rec = stage_record(ctx, stage)
        if rec is None:
            out[stage] = None
            continue
        out[stage] = {k: rec.get(k) for k in ("status", "device", "runtime_s", "error", "fallback_from_cuda", "finished_at")}
        out[stage]["model"] = (rec.get("model") or {}).get("name") if isinstance(rec.get("model"), dict) else rec.get("model")
    return out
