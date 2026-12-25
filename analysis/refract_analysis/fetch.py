"""The models the analysis downloads, and whether this computer can run it.

    refract models            what is downloaded, from where, how large, under which licence, and what is here
    refract models --fetch    download what is not here yet, one after another, with progress
    refract check             the card, the memory, the programs, the Hugging Face account and the models

Without this the models come one by one in the middle of the first song's analysis, about 9.5 GB behind
a bar that does not move; the setup (setup.cmd in the repo's root) runs both before any song is added.
Every model comes from its own authors' page; none is in this repo.
"""
from __future__ import annotations

import json
import os
import shutil
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable

def gated_help(repo: str) -> str:
    """What a person without access is told, wherever they meet it (a failed import shows it whole)."""
    return (f"the notes model needs a free Hugging Face account that has accepted its licence. "
            f"1. Open https://huggingface.co/{repo} , sign in and accept. "
            f"2. Close Refract's black window and run setup.cmd again (or: uvx hf auth login). 3. Start it, and try the song again.")


@dataclass
class Item:
    key: str
    name: str
    what: str                      # what the analysis has it for
    mb: int                        # the download, in megabytes
    licence: str
    page: str
    files: list[tuple[str, str, str | None]] = field(default_factory=list)   # (repo, file, revision) on Hugging Face
    gated: bool = False
    here: Callable[[], bool] | None = None                                   # for what does not come from there
    fetch: Callable[[], None] | None = None


def _models_dir() -> Path:
    from .config import models_root, work_root
    return models_root(work_root())


# the four networks of htdemucs_ft, one a stem, and the file that names them
DEMUCS_FILES = ("htdemucs_ft.yaml", "f7e0c4bc-ba3fe64a.th", "d12395a8-e57c48e6.th", "92cfc3b6-ef3bcb9c.th", "04573f0d-f3cf25b2.th")


def _demucs_here() -> bool:
    d = _models_dir()
    return all((d / f).exists() and (f.endswith(".yaml") or (d / f).stat().st_size > 80_000_000) for f in DEMUCS_FILES)


def _demucs_fetch() -> None:
    import logging
    from audio_separator.separator import Separator
    d = _models_dir()
    d.mkdir(parents=True, exist_ok=True)
    Separator(log_level=logging.WARNING, model_file_dir=str(d), info_only=True).download_model_files("htdemucs_ft.yaml")


def _beats_here() -> bool:
    from .stages.beats import checkpoint_path
    return checkpoint_path().exists()


def _beats_fetch() -> None:
    from .stages.beats import ensure_checkpoint
    ensure_checkpoint()


def items(profile: str | None = None) -> list[Item]:
    """What the profile downloads (the local configuration's, else the default): the lighter ones take the small
    notes model, and "dev" goes without the last four."""
    from .config import local_option
    from .stages import DEFAULT_PROFILE, PROFILES
    from .stages.structure import REVISION as SONGFORMER
    stages = PROFILES.get(profile or local_option("profile") or DEFAULT_PROFILE, PROFILES[DEFAULT_PROFILE])["stages"]
    small = "notes_muscriptor_small" in stages
    notes = f"MuScriptor/muscriptor-{'small' if small else 'medium'}"
    drop = set() if "structure" in stages else {"songformer"}
    drop |= set() if "character" in stages else {"mulan", "muq", "xlm-roberta"}
    hf = "https://huggingface.co/"
    every = [
        Item("muscriptor", f"MuScriptor {'small' if small else 'medium'}", "every note and drum hit", 412 if small else 1228, "CC BY-NC 4.0, and its own terms",
             hf + notes, [(notes, "model.safetensors", None), (notes, "config.json", None)], gated=True),
        Item("demucs", "Demucs v4 (htdemucs_ft)", "the song taken apart: voice, drums, bass, the rest", 337, "MIT (the code; none stated for the weights)",
             "https://github.com/facebookresearch/demucs", here=_demucs_here, fetch=_demucs_fetch),
        Item("beats", "Beat This!", "beats and bars", 81, "MIT", "https://github.com/CPJKU/beat_this", here=_beats_here, fetch=_beats_fetch),
        Item("songformer", "SongFormer", "verse, chorus, bridge", 2755, "CC BY 4.0; holds MuQ, CC BY-NC 4.0",
             hf + "ASLP-lab/SongFormer", [("ASLP-lab/SongFormer", f, SONGFORMER) for f in ("model.safetensors", "config.json", "modeling_songformer.py")]),
        Item("mulan", "MuQ-MuLan large", "what kind of music it is", 2654, "CC BY-NC 4.0", hf + "OpenMuQ/MuQ-MuLan-large",
             [("OpenMuQ/MuQ-MuLan-large", f, None) for f in ("config.json", "pytorch_model.bin")]),
        Item("muq", "MuQ large", "where the music changes", 1334, "CC BY-NC 4.0", hf + "OpenMuQ/MuQ-large-msd-iter",
             [("OpenMuQ/MuQ-large-msd-iter", f, None) for f in ("config.json", "model.safetensors")]),
        Item("xlm-roberta", "XLM-RoBERTa base", "reads the words MuQ-MuLan compares a song with", 1130, "MIT", hf + "FacebookAI/xlm-roberta-base",
             [("xlm-roberta-base", f, None) for f in ("config.json", "tokenizer_config.json", "tokenizer.json", "sentencepiece.bpe.model", "model.safetensors")]),
    ]
    return [it for it in every if it.key not in drop]


def is_here(it: Item) -> bool:
    if it.here is not None:
        return it.here()
    from huggingface_hub import try_to_load_from_cache
    return all(isinstance(try_to_load_from_cache(repo, name, revision=rev), str) for repo, name, rev in it.files)


def access(repo: str) -> str:
    """Whether this computer's Hugging Face login may download a gated model: "ok", "login" (none, or it is no
    longer good), "accept" (its page has not been accepted yet) or "offline"."""
    from huggingface_hub import HfApi, get_token
    from huggingface_hub.errors import GatedRepoError, HfHubHTTPError, RepositoryNotFoundError
    if not get_token():
        return "login"
    try:
        HfApi().auth_check(repo)
        return "ok"
    except GatedRepoError:
        return "accept"
    except RepositoryNotFoundError:
        return "login"
    except HfHubHTTPError as e:
        # (403: a token that may not read gated models, as a fine-grained one made without that)
        return "login" if getattr(e.response, "status_code", None) in (401, 403) else "offline"
    except Exception:  # noqa: BLE001  (no network, in whatever words)
        return "offline"


def _fetch_one(it: Item) -> None:
    if it.fetch is not None:
        return it.fetch()
    from huggingface_hub import hf_hub_download, snapshot_download
    if it.key == "songformer":           # (its code comes with it: every file but the weights in their other formats)
        from .stages.structure import fetch_model
        fetch_model()
        return
    for repo, name, rev in it.files:
        hf_hub_download(repo, name, revision=rev)


def size(mb: float) -> str:
    return f"{mb / 1000:.1f} GB" if mb >= 1000 else f"{mb:.0f} MB"


def cmd_models(fetch: bool = False, as_json: bool = False) -> int:
    """0: everything is here; 3: a model waits for the person (an account, a licence); 1: a download failed, or
    (without `fetch`) something is not here yet."""
    all_items = items()
    have = {it.key: is_here(it) for it in all_items}
    if as_json:
        print(json.dumps({"models": [{"key": it.key, "name": it.name, "what": it.what, "mb": it.mb, "licence": it.licence,
                                      "page": it.page, "gated": it.gated, "here": have[it.key]} for it in all_items]}))
        return 0 if all(have.values()) else 1
    for it in all_items:
        print(f"  {'here' if have[it.key] else '    '}  {it.name:26s} {size(it.mb):>7s}  {it.what}")
        print(f"        {'':26s} {'':>7s}  {it.licence}  {it.page}")
    missing = [it for it in all_items if not have[it.key]]
    if not missing:
        print("\nEvery model is here.")
        return 0
    print(f"\n{len(missing)} to download, {size(sum(it.mb for it in missing))}.")
    if not fetch:
        return 1
    code = 0
    # the one that may need the person first, so that they are not called back an hour later
    for n, it in enumerate(sorted(missing, key=lambda x: not x.gated), 1):
        print(f"\n[{n}/{len(missing)}] {it.name}, {size(it.mb)}", flush=True)
        if it.gated:
            state = access(it.files[0][0])
            if state in ("login", "accept"):
                print(f"  not yet: {gated_help(it.files[0][0])}", flush=True)
                code = 3
                continue
        try:
            _fetch_one(it)
            if not is_here(it):
                raise RuntimeError("it is not whole")
            print("  done", flush=True)
        except Exception as e:  # noqa: BLE001
            print(f"  failed: {type(e).__name__}: {str(e)[:400]}", flush=True)
            code = code or 1
    if code == 1:
        print("\nWhat did not come is downloaded where it stopped when this is run again.")
    return code


# ---------------------------------------------------------------- the computer

def _ram_gb() -> float:
    if sys.platform != "win32":
        try:
            return os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / 2**30
        except (AttributeError, ValueError, OSError):
            return 0.0
    import ctypes

    class Status(ctypes.Structure):
        _fields_ = [("length", ctypes.c_ulong), ("load", ctypes.c_ulong)] + [(n, ctypes.c_ulonglong) for n in "abcdefg"]
    s = Status()
    s.length = ctypes.sizeof(s)
    return s.a / 2**30 if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(s)) else 0.0


def look() -> dict:
    """What the analysis finds on this computer."""
    from . import models
    from .config import local_option, work_root
    from .stages import PROFILES
    root = work_root()
    there = root
    while not there.exists() and there != there.parent:
        there = there.parent
    card = None
    try:
        import torch
        if torch.cuda.is_available():
            card = {"name": torch.cuda.get_device_name(0), "gb": round(models.total_vram_gib(), 1), "too_old": models.card_too_old()}
    except Exception as e:  # noqa: BLE001
        card = {"broken": f"{type(e).__name__}: {e}"[:300]}
    todo = items()
    notes = todo[0]
    return {"card": card, "ram_gb": round(_ram_gb(), 1), "ffmpeg": shutil.which("ffmpeg"), "ffprobe": shutil.which("ffprobe"),
            "work_dir": str(root), "free_gb": round(shutil.disk_usage(there).free / 1e9, 1) if there.exists() else None,
            "profile": local_option("profile"), "profiles": sorted(PROFILES),
            "notes_repo": notes.files[0][0], "notes_model": "here" if is_here(notes) else access(notes.files[0][0]),
            "missing_models": [it.name for it in todo if not is_here(it)]}


def cmd_check(as_json: bool = False) -> int:
    """0: a song can be analysed as things are; 1: something is in the way."""
    f = look()
    if as_json:
        print(json.dumps(f))
    bad: list[str] = []
    said: list[tuple[str, str]] = []
    c = f["card"]
    if c is None:
        said.append(("!", "No NVIDIA card that PyTorch can use: songs would be analysed on the processor, very slowly. If this computer has one, update its driver: nvidia.com/drivers"))
    elif "broken" in c:
        bad.append("PyTorch")
        said.append(("NO", f"PyTorch does not start ({c['broken']}). It needs the Microsoft Visual C++ runtime: winget install Microsoft.VCRedist.2015+.x64, then run setup.cmd again"))
    elif c["too_old"]:
        said.append(("!", f"{c['name']}: too old for this PyTorch (it takes an RTX 20 series card or newer): songs would be analysed on the processor, very slowly."))
    else:
        said.append(("ok" if c["gb"] >= 7.5 else "!", f"{c['name']}, {c['gb']:.0f} GB" + ("" if c["gb"] >= 7.5 else ": 8 GB is advised; close the show (X) and other games before an import")))
    ram = f["ram_gb"]
    if ram >= 24 or f["profile"] == "dev":
        said.append(("ok", f"{ram:.0f} GB of memory" + (", with the lighter analysis" if f["profile"] == "dev" else "")))
    else:
        said.append(("!", f'{ram:.0f} GB of memory: 32 GB is advised. With less, put "profile": "dev" in analysis/tracks.local.json (docs/SETUP.md)'))
    if f["profile"] and f["profile"] not in f["profiles"]:
        bad.append("profile")
        said.append(("NO", f'"profile": "{f["profile"]}" in analysis/tracks.local.json is none there is; "dev" is the lighter analysis, "medium" the usual one'))
    for name in ("ffmpeg", "ffprobe"):
        if f[name]:
            said.append(("ok", name))
        else:
            bad.append(name)
            said.append(("NO", f"{name} is not found: winget install Gyan.FFmpeg, then open a new window"))
    if f["free_gb"] is None:
        bad.append("songs folder")
        said.append(("NO", f"the songs folder, {f['work_dir']}, is on a drive that is not there (analysis/tracks.local.json names it)"))
    else:
        said.append(("ok" if f["free_gb"] > 5 else "!", f"songs are kept in {f['work_dir']} ({f['free_gb']:.0f} GB free; a song takes about 50 MB, and four times that while it is read)"))
    if f["notes_model"] not in ("here", "ok"):
        bad.append("notes model")
        said.append(("NO", gated_help(f["notes_repo"]) if f["notes_model"] != "offline" else "the notes model is not here, and Hugging Face does not answer"))
    if f["missing_models"]:
        bad.append("models")
        said.append(("NO", f"not downloaded yet: {', '.join(f['missing_models'])} (setup.cmd goes on with them)"))
    if not as_json:
        for mark, line in said:
            print(f"  {mark:3s} {line}")
        print("\nReady to analyse songs." if not bad else "\nNot ready yet: see the lines marked NO.")
    return 1 if bad else 0
