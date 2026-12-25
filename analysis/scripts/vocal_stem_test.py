"""Experiment: MuScriptor on the vocal stem, constrained to voice, against Basic Pitch on the same
stem and MuScriptor's own voice notes from the mix.

usage: python scripts/vocal_stem_test.py <slug> [--variant medium] [--no-unconstrained]

Writes <entry>/reference/muscriptor-vocal-stem.json (the notes of both runs) and, for viewing,
adds `vocals@muscriptor-stem` (and `vocals@muscriptor-stem-free`) to maps/<slug>.eval.json until
the next assemble. Nothing in the map itself changes.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from refract_analysis.config import MAPS_DIR, track_context  # noqa: E402


def load_stage(ctx, name):
    p = Path(ctx.stage_json(name))
    return json.loads(p.read_text(encoding="utf-8"))["data"] if p.exists() else None


def run_muscriptor(wav: Path, variant: str, instruments, device: str = "cuda", cfg: float = 1.0):
    from muscriptor import TranscriptionModel, NoteEndEvent
    t0 = time.perf_counter()
    model = TranscriptionModel.load_model(weights_path=variant, device=device)
    notes: dict[str, list] = {}
    for ev in model.transcribe(str(wav), instruments=instruments, cfg_coef=cfg):
        if isinstance(ev, NoteEndEvent):
            s = ev.start_event
            notes.setdefault(s.instrument, []).append([round(float(s.start_time), 3), round(float(ev.end_time), 3), int(s.pitch)])
    for k in notes:
        notes[k].sort()
    return notes, round(time.perf_counter() - t0, 1)


def onset_match(a, b, tol=0.08):
    """(matched, precision, recall, f1, pitch agreement within 1 semitone among matches) for note lists [on, off, midi]."""
    a = sorted(a)
    b = sorted(b)
    bt = np.array([n[0] for n in b]) if b else np.zeros(0)
    used = np.zeros(len(b), bool)
    matched = same_pitch = 0
    for on, _off, pitch in a:
        j = np.searchsorted(bt, on - tol)
        best, bd = -1, tol + 1e-9
        while j < len(b) and bt[j] <= on + tol:
            if not used[j] and abs(bt[j] - on) < bd:
                best, bd = j, abs(bt[j] - on)
            j += 1
        if best >= 0:
            used[best] = True
            matched += 1
            same_pitch += abs(b[best][2] - pitch) <= 1
    p = matched / len(b) if b else 0.0
    r = matched / len(a) if a else 0.0
    f = 2 * p * r / (p + r) if (p + r) else 0.0
    return matched, round(p, 2), round(r, 2), round(f, 2), (round(same_pitch / matched, 2) if matched else None)


def busy_coverage(ref_notes, test_notes, duration, win=4.0, busy=6):
    edges = np.arange(0, duration + win, win)
    rh = np.histogram([n[0] for n in ref_notes], edges)[0]
    th = np.histogram([n[0] for n in test_notes], edges)[0]
    sung = rh >= busy
    return int(sung.sum()), int((sung & (th == 0)).sum())


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("slug")
    ap.add_argument("--variant", default="medium")
    ap.add_argument("--no-unconstrained", action="store_true")
    ap.add_argument("--stem", choices=["auto", "htdemucs", "bsroformer"], default="auto", help="which vocal stem to feed (auto: BS-RoFormer when it ran)")
    ap.add_argument("--tag", default="", help="suffix for the output file and the viewer alternate")
    ap.add_argument("--cfg", type=float, default=1.0, help="classifier-free guidance strength (the paper uses 2)")
    a = ap.parse_args()
    ctx = track_context(a.slug)
    sv = load_stage(ctx, "separate_vocals")
    s4 = load_stage(ctx, "separate4")
    use_rof = (a.stem == "bsroformer") or (a.stem == "auto" and sv and "vocals" in sv.get("stems", {}))
    stem = Path(sv["stems"]["vocals"]) if use_rof else Path(s4["stems"]["vocals"])
    stem_kind = "bsroformer" if use_rof else "htdemucs"
    bp = load_stage(ctx, "notes_basicpitch")["notes"]
    bp_voc = bp.get("vocals") or bp.get("vocals_demucs") or []
    mix = None
    for st in ("notes_muscriptor_medium", "notes_muscriptor", "notes_muscriptor_small"):
        d = load_stage(ctx, st)
        if d and d.get("variant") == a.variant:
            mix = d
            break
    mix_voice = (mix or {}).get("notes", {}).get("voice", [])
    m = json.loads((MAPS_DIR / f"{a.slug}.json").read_text(encoding="utf-8"))
    duration = float(m["track"]["duration_s"])

    try:
        from muscriptor.tokenizer import MT3_FULL_PLUS_GROUP_NAMES
    except ImportError:
        from muscriptor.tokenizer.mt3 import MT3_FULL_PLUS_GROUP_NAMES
    names = list(MT3_FULL_PLUS_GROUP_NAMES.keys()) if hasattr(MT3_FULL_PLUS_GROUP_NAMES, "keys") else list(MT3_FULL_PLUS_GROUP_NAMES)
    voice = next((n for n in names if n in ("voice", "vocals", "vocal")), None) or next((n for n in names if "voi" in n or "voc" in n), None)
    print(f"{a.slug}: stem {stem_kind} {stem.name}; instrument groups {len(names)}, voice group = {voice!r}; Basic Pitch vocal notes {len(bp_voc)}, mix-run voice notes {len(mix_voice)}")

    out = {"slug": a.slug, "variant": a.variant, "stem": str(stem), "stem_kind": stem_kind, "runs": {}}
    constrained, t1 = run_muscriptor(stem, a.variant, [voice] if voice else None, cfg=a.cfg)
    out["runs"]["constrained"] = {"instruments": [voice], "runtime_s": t1, "notes": constrained}
    print(f"  constrained to {voice}: {t1}s, notes per instrument {dict((k, len(v)) for k, v in constrained.items())}")
    if not a.no_unconstrained:
        free, t2 = run_muscriptor(stem, a.variant, None, cfg=a.cfg)
        out["runs"]["unconstrained"] = {"instruments": None, "runtime_s": t2, "notes": free}
        print(f"  unconstrained on the stem: {t2}s, notes per instrument {dict((k, len(v)) for k, v in free.items())}")
    ref_dir = Path(ctx.work_dir) / "reference"
    ref_dir.mkdir(exist_ok=True)
    (ref_dir / f"muscriptor-vocal-stem{a.tag}.json").write_text(json.dumps(out), encoding="utf-8")

    def report(label, notes):
        matched, p, r, f, pitch_ok = onset_match(notes, bp_voc)
        busy, silent = busy_coverage(bp_voc, notes, duration)
        med_dur = round(float(np.median([n[1] - n[0] for n in notes])), 2) if notes else None
        print(f"  {label:34s} notes {len(notes):5d}  vs Basic Pitch: onsets matched {matched:4d} P {p:.2f} R {r:.2f} F1 {f:.2f}, same pitch {pitch_ok}  "
              f"busy windows silent {silent}/{busy}  median note {med_dur}s")

    print("against Basic Pitch on the vocal stem (+-80 ms onsets; 'same pitch' = within a semitone among matches):")
    report("mix run, voice class", mix_voice)
    cv = constrained.get(voice, []) if voice else sum(constrained.values(), [])
    report(f"stem run, constrained to {voice}", cv)
    if not a.no_unconstrained:
        all_free = sum(free.values(), [])
        report("stem run, free, all instruments", all_free)
        report("stem run, free, voice class only", free.get(voice, []))

    # expose in the viewer until the next assemble
    ev_path = MAPS_DIR / f"{a.slug}.eval.json"
    ev = json.loads(ev_path.read_text(encoding="utf-8"))
    ev["alternates"][f"vocals@muscriptor-stem{a.tag}"] = {"kind": "pitched", "notes": [[on, off, midi, 1.0] for on, off, midi in cv],
                                                  "note": f"experiment: MuScriptor {a.variant} on the {stem_kind} vocal stem constrained to {voice}; gone on the next assemble"}
    if not a.no_unconstrained:
        ev["alternates"]["vocals@muscriptor-stem-free"] = {"kind": "pitched", "notes": [[on, off, midi, 1.0] for on, off, midi in sum(free.values(), [])],
                                                           "note": "experiment: MuScriptor on the vocal stem, unconstrained, all instruments"}
    ev_path.write_text(json.dumps(ev), encoding="utf-8")
    print(f"  viewer: alternates vocals@muscriptor-stem{'' if a.no_unconstrained else ' and vocals@muscriptor-stem-free'} added to {ev_path.name} (temporary)")


if __name__ == "__main__":
    main()
