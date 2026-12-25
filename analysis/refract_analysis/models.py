"""Loaded-model registry for the long-lived worker.

A stage asks for a model by key and passes the loader; the first call loads, later calls in the same
process get the same object. In the one-process-per-stage mode (the default of `refract run`) the
registry is empty every time and costs nothing. In `refract worker` it is what saves the model
load per stage (about two of the thirteen minutes of a medium run on the pilot machine).

Memory: the registry keeps a VRAM budget. Before a load, if the card has less than
BUDGET_FREE_GIB free (or less than the loader's declared need) every cached model is released
first; a loader that still fails with a CUDA out-of-memory error gets one retry after a release.
Models flagged `keep=False` are never cached (SongFormer: ~10 GB of host RAM on the CPU fallback,
released as soon as its stage is done). The budget matters: on the first two-track worker run the
registry held six models (10 GB), SongFormer ran the card out of memory, and every CUDA stage
after that failed inside a poisoned context (cuDNN would not initialise, BS-RoFormer refused its
device, Beat This could not open its checkpoint). A CUDA context does not recover from that in
the same process, so the point is never to get there.
"""
from __future__ import annotations

import gc
from typing import Any, Callable

_cache: dict[str, Any] = {}
BUDGET_FREE_GIB = 4.0


def is_oom(exc: BaseException) -> bool:
    s = str(exc).lower()
    return "out of memory" in s or "cuda error" in s or "cublas" in s or "cudnn" in s


def free_vram_gib() -> float:
    """Free VRAM on the current CUDA device in GiB; infinity without CUDA."""
    try:
        import torch
        if torch.cuda.is_available():
            free, _total = torch.cuda.mem_get_info()
            return free / 2**30
    except Exception:  # noqa: BLE001
        pass
    return float("inf")


def total_vram_gib() -> float:
    """The card's whole VRAM in GiB; 0 without CUDA."""
    try:
        import torch
        if torch.cuda.is_available():
            _free, total = torch.cuda.mem_get_info()
            return total / 2**30
    except Exception:  # noqa: BLE001
        pass
    return 0.0


def too_old(card: tuple[int, int], builds: list[str]) -> bool:
    """Whether none of the kinds of card PyTorch was built for (`sm_86` is 8.6) runs on this one: a card runs what
    was built for its own generation at its own step or below."""
    known = [(int(b[3:-1]), int(b[-1])) for b in builds if b.startswith("sm_") and b[3:].isdigit()]
    return bool(known) and not any(major == card[0] and minor <= card[1] for major, minor in known)


def card_too_old() -> bool:
    """A card CUDA sees and this PyTorch has no code for (a GTX 10 series card): it says it is available, and the
    first real operation on it fails."""
    try:
        import torch
        return torch.cuda.is_available() and too_old(torch.cuda.get_device_capability(0), torch.cuda.get_arch_list())
    except Exception:  # noqa: BLE001
        return False


def ensure_room(need_gib: float = 0.0) -> int:
    """Release every cached model when the card has less free VRAM than the budget (or the
    declared need). Returns how many models were released."""
    if not _cache:
        return 0
    if free_vram_gib() < max(BUDGET_FREE_GIB, need_gib):
        return release_all()
    return 0


def get(key: str, loader: Callable[[], Any], keep: bool = True, need_gib: float = 0.0) -> Any:
    if key in _cache:
        return _cache[key]
    ensure_room(need_gib)
    try:
        obj = loader()
    except Exception as e:  # noqa: BLE001
        if not is_oom(e) or not _cache:
            raise
        release_all()
        obj = loader()
    if keep:
        _cache[key] = obj
    return obj


def loaded() -> list[str]:
    return sorted(_cache)


def release(key: str) -> bool:
    obj = _cache.pop(key, None)
    if obj is None:
        return False
    del obj
    _free()
    return True


def release_all() -> int:
    n = len(_cache)
    _cache.clear()
    _free()
    return n


def free() -> None:
    """Hand back what is no longer referenced: a model that was not kept (`keep=False`) is only gone
    from the card and from RAM once the collector has run and torch's cache is emptied."""
    _free()


def _free() -> None:
    gc.collect()
    import sys
    torch = sys.modules.get("torch")       # (never imported for this alone: three seconds, in a process that may not need it)
    if torch is None:
        return
    try:
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
    except Exception:  # noqa: BLE001
        pass
