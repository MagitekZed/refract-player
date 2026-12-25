"""Paths, the local (gitignored) configuration and the per-track context.

The configuration file `analysis/tracks.local.json` names the work root (outside the repo) and the
eval set: a slug and title per audio file. `refract analyze <file>` needs only the work root
(`REFRACT_WORK_DIR` works too, for the app sidecar case); `refract run <slug>` and the viewer use the
named tracks.
"""
from __future__ import annotations

import json
import os
import sys
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from .reads import read_json

ANALYSIS_DIR = Path(__file__).resolve().parents[1]
REPO_DIR = ANALYSIS_DIR.parent
MAPS_DIR = REPO_DIR / "maps"
SHIMS_DIR = ANALYSIS_DIR / "shims"
TRACKS_LOCAL = ANALYSIS_DIR / "tracks.local.json"
TRACKS_LOCAL_LEGACY = REPO_DIR / "pilot" / "tracks.local.json"   # where the pilot kept it
# where songs are kept when nothing names a folder (rig/server/paths.ts and planner/src/library/cover.ts have the same;
# not "Refract", which is what a copy of the repo in the same folder is called)
DEFAULT_WORK_DIR = Path.home() / "RefractSongs"
MARKER = "track.json"   # per cache entry: slug, title, source path and the source hash


@dataclass
class TrackContext:
    slug: str
    title: str
    audio_path: Path          # the owner's original file (never copied into git)
    work_dir: Path            # <work_root>/<entry>
    models_dir: Path          # audio-separator weights: <work_root>/models unless the configuration names a folder
    source_sha256: str | None = None

    @property
    def mix_wav(self) -> Path:
        return self.work_dir / "mix.wav"

    @property
    def stems_dir(self) -> Path:
        return self.work_dir / "stems"

    @property
    def stages_dir(self) -> Path:
        return self.work_dir / "stages"

    @property
    def logs_dir(self) -> Path:
        return self.work_dir / "logs"

    @property
    def marker(self) -> Path:
        return self.work_dir / MARKER

    def stem(self, group: str, name: str) -> Path:
        return self.stems_dir / group / f"{name}.wav"

    def stage_json(self, stage: str) -> Path:
        return self.stages_dir / f"{stage}.json"

    def ensure_dirs(self) -> None:
        for d in (self.work_dir, self.stems_dir, self.stages_dir, self.logs_dir, self.models_dir):
            d.mkdir(parents=True, exist_ok=True)

    def write_marker(self) -> None:
        """Record what this entry is, so the cache can find it by hash and the viewer by slug."""
        if self.source_sha256 is None:
            return
        existing = {}
        if self.marker.exists():
            try:
                existing = read_json(self.marker)
            except json.JSONDecodeError:
                existing = {}
        data = {"slug": self.slug, "title": self.title, "source_path": str(self.audio_path),
                "source_sha256": self.source_sha256,
                "created_at": existing.get("created_at") or datetime.now(timezone.utc).isoformat(timespec="seconds")}
        if existing != data:
            write_json_atomic(self.marker, data)


def write_json_atomic(path: Path, data: dict) -> None:
    """Write via a temp file and an atomic replace, so another process never reads a partial file."""
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, path)


def _config_path() -> Path | None:
    if TRACKS_LOCAL.exists():
        return TRACKS_LOCAL
    if TRACKS_LOCAL_LEGACY.exists():
        print(f"note: using {TRACKS_LOCAL_LEGACY}; move it to {TRACKS_LOCAL}", file=sys.stderr)
        return TRACKS_LOCAL_LEGACY
    return None


def load_config() -> dict:
    """{"tracks": {slug: {title, audio}}, "work_dir": path}, and optionally "models_dir" (see
    `models_root`) and "venv" (the folder of the Python environment, for the player: it starts the
    analysis with UV_PROJECT_ENVIRONMENT set to it), "profile" (the one a song is analysed with where
    none is asked for: "dev" for a computer with 16 GB of memory) and "keep_stems" (true: a song's parts
    stay on the disk once its map is written; cache.tidy). Without a config file, or a work_dir in
    it, the work root is REFRACT_WORK_DIR, else DEFAULT_WORK_DIR."""
    p = _config_path()
    if p is not None:
        try:
            cfg = read_json(p)
        except ValueError as e:
            # (not gone past: what it says may be there to keep the heavy analysis off a small computer)
            sys.exit(f"{p} does not read as JSON ({e}): write its folders with forward slashes (D:/Music), then start Refract again.")
        cfg.setdefault("tracks", {})
    else:
        cfg = {"tracks": {}}
    cfg["work_dir"] = os.environ.get("REFRACT_WORK_DIR") or cfg.get("work_dir") or str(DEFAULT_WORK_DIR)
    return cfg


def work_root() -> Path:
    return Path(load_config()["work_dir"])


def local_option(name: str, default=None):
    """One key of the local configuration (`tracks.local.json`), or `default` where there is no file,
    no such key, or a file that will not read: an option is never a reason for a stage to stop."""
    p = _config_path()
    if p is None:
        return default
    try:
        return read_json(p).get(name, default)
    except (OSError, ValueError):
        return default


def models_root(work_root: Path) -> Path:
    """Where audio-separator keeps its checkpoints: REFRACT_MODELS_DIR, else `models_dir` in the local
    configuration, else <work_root>/models. (On the owner's machine the work dir is on a pool of USB
    hard disks: the checkpoints load from an SSD in a fraction of the time, and a damaged read of one
    there made the library download it again.)"""
    env = os.environ.get("REFRACT_MODELS_DIR")
    if env:
        return Path(env)
    p = _config_path()
    if p is not None:
        try:
            d = read_json(p).get("models_dir")
            if d:
                return Path(d)
        except (OSError, ValueError):
            pass
    return Path(work_root) / "models"


def track_context(slug: str) -> TrackContext:
    """The cache entry for a named eval track (by its source file's content hash)."""
    from .cache import open_entry
    cfg = load_config()
    if slug not in cfg["tracks"]:
        sys.exit(f"Unknown track '{slug}'. Known: {', '.join(cfg['tracks']) or '(none)'}")
    t = cfg["tracks"][slug]
    return open_entry(Path(cfg["work_dir"]), Path(t["audio"]), slug=slug, title=t["title"])


def all_slugs() -> list[str]:
    return list(load_config()["tracks"].keys())


def ensure_shims_on_path() -> None:
    p = str(SHIMS_DIR)
    if p not in sys.path:
        sys.path.insert(0, p)
    os.environ.setdefault("PYTHONPATH", p)
