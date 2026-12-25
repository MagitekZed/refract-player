"""Train the voice stage's model (refract_analysis/stages/voice.py) on the library: who sings each song, as the owner
and I know the records, from `<work_root>/reference/voice-labels.json` ({"<slug>": "F" | "M" | "D" | "-"}: a woman, a
man, a duet, no lead voice; outside the repo with the rest of the owner's library), the features from each song's
vocal stem and vocal notes in the work dir. A logistic regression on the standardised features with an L2 penalty
(`C`, the classes weighted to balance), fitted by Newton's method in numpy (no new dependency). Prints each song's
leave-one-out score (a model trained on the others), then writes refract_analysis/voice_model.json from all of them.

    python scripts/train_voice.py [--c 0.1] [--dry-run]
"""
from __future__ import annotations

import argparse
import json
import sys
from types import SimpleNamespace
from pathlib import Path

import numpy as np

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from refract_analysis.audio import load_mono  # noqa: E402
from refract_analysis.config import work_root  # noqa: E402
from refract_analysis.reads import read_json  # noqa: E402
from refract_analysis.stages import voice  # noqa: E402


def fit(X: np.ndarray, y: np.ndarray, C: float) -> dict:
    """Standardise, then minimise the class-weighted log loss + |w|^2 / (2C) (scikit-learn's LogisticRegression)."""
    mean, scale = X.mean(axis=0), X.std(axis=0) + 1e-9
    Z = np.hstack([(X - mean) / scale, np.ones((len(X), 1))])
    cw = np.where(y == 1, len(y) / (2 * max(1, y.sum())), len(y) / (2 * max(1, len(y) - y.sum())))
    w = np.zeros(Z.shape[1])
    reg = np.full(Z.shape[1], 1 / C)
    reg[-1] = 0.0                                   # (the intercept is not penalised)
    for _ in range(100):
        p = 1 / (1 + np.exp(-Z @ w))
        g = Z.T @ (cw * (p - y)) + reg * w
        H = (Z * (cw * p * (1 - p))[:, None]).T @ Z + np.diag(reg + 1e-9)
        step = np.linalg.solve(H, g)
        w -= step
        if np.abs(step).max() < 1e-8:
            break
    return {"mean": mean.tolist(), "scale": scale.tolist(), "coef": w[:-1].tolist(), "intercept": float(w[-1])}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--c", type=float, default=0.1)
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    root = work_root()
    labels = json.loads((root / "reference" / "voice-labels.json").read_text(encoding="utf-8"))
    rows = []
    for slug, who in sorted(labels.items()):
        if who not in ("F", "M"):
            continue
        d = root / slug
        stem, notes_json = d / "stems" / "htdemucs_ft" / "vocals.wav", d / "stages" / "notes_muscriptor_vocals.json"
        if not stem.exists() or not notes_json.exists():
            print(f"  (no stem or vocal notes for {slug})")
            continue
        notes = voice.sung(SimpleNamespace(stage_json=lambda s, d=d: d / "stages" / f"{s}.json"), read_json)
        y, sr = load_mono(stem, sr=voice.SR)
        ws = voice.windows(notes, len(y) / sr)
        if not ws:
            print(f"  (no sung windows for {slug})")
            continue
        x, _ = voice.features(y, sr, ws)
        rows.append((slug, who, x))
    X = np.array([r[2] for r in rows])
    Y = np.array([1 if r[1] == "F" else 0 for r in rows])
    right = 0
    for i, (slug, who, _) in enumerate(rows):
        keep = np.arange(len(rows)) != i
        p = voice.score(X[i], fit(X[keep], Y[keep], a.c))
        ok = (p > 0.5) == (who == "F")
        right += ok
        print(f"{'  ' if ok else 'XX'} {who} {slug[:44]:44s} {p:.2f}")
    print(f"leave-one-out: {right} of {len(rows)} right ({int(Y.sum())} sung by women), C {a.c}")
    if not a.dry_run:
        model = {"about": "the voice stage's logistic regression (scripts/train_voice.py): a woman's voice's probability "
                          "from the vocal stem's MFCC means and spreads", "c": a.c, "songs": len(rows),
                 "leave_one_out": f"{right}/{len(rows)}", **fit(X, Y, a.c)}
        voice.WEIGHTS.write_text(json.dumps(model, indent=1), encoding="utf-8")
        print("wrote", voice.WEIGHTS)


main()
