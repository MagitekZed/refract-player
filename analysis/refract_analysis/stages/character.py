"""Character via MuQ / MuQ-MuLan (Tencent, 2025):
- MuQ-MuLan zero-shot tags for the whole song and per section (text prompts in words);
- MuQ per-bar embeddings (mean of the 25 Hz hidden states) -> bar novelty;
- section identity by greedy clustering of section embeddings."""
from __future__ import annotations

import numpy as np

MODEL = {"name": "MuQ-MuLan-large (zero-shot tags) + MuQ-large-msd-iter (bar embeddings)",
         "repos": ["OpenMuQ/MuQ-MuLan-large", "OpenMuQ/MuQ-large-msd-iter"]}
# 2: the genre group gains "hip-hop, rap" and "funk, disco" (2026-11-10, agreed by the owner): In Da Club and Get
# Lucky took their palette and title face from the nearest tags the vocabulary had. New tags go at the end of the
# last group, so every earlier tag keeps its index in `tag_list` and in each section's `sims`. (The re-run found two
# runs of one track giving section similarities up to 0.5 apart, other identity letters and other bar novelty: the
# mix had been read damaged, which audio.py's verified read now prevents; the earlier maps may carry such reads.)
VERSION = 2

TAGS = {
    "energy": ["calm, quiet, gentle music", "moderate energy music", "energetic, intense, powerful music",
               "aggressive, heavy, brutal music"],
    "speed": ["slow tempo music", "medium tempo music", "fast tempo music", "very fast, frantic music"],
    "mood": ["melancholic, sad music", "dark, menacing, ominous music", "euphoric, uplifting, joyful music",
             "tense, anxious, suspenseful music", "dreamy, atmospheric, ambient music", "angry, furious music"],
    "texture": ["sparse, minimal arrangement", "dense, wall-of-sound arrangement", "acoustic instruments",
                "electronic synthesizers", "distorted electric guitars", "orchestral strings"],
    "genre": ["heavy metal", "thrash metal", "psytrance, psychedelic trance", "electronic dance music",
              "alternative rock", "folk rock", "pop", "ballad", "hip-hop, rap", "funk, disco"],
}


def _segment(y, sr, start, end, max_s=30.0):
    a, b = int(start * sr), int(min(end, start + max_s) * sr)
    seg = y[a:b]
    return seg if len(seg) > sr else None


def _grouped(sims):
    out, i = {}, 0
    for g, tags in TAGS.items():
        sl = sims[i: i + len(tags)]
        i += len(tags)
        order = np.argsort(-sl)
        out[g] = [[tags[k], round(float(sl[k]), 4)] for k in order]
    return out


def run(ctx, device: str) -> dict:
    import torch
    from muq import MuQ, MuQMuLan
    from ..audio import load_mono
    from ..reads import read_json

    y, sr = load_mono(ctx.mix_wav, sr=24000)
    dur = len(y) / sr

    sections = []
    sj = ctx.stage_json("structure")
    if sj.exists():
        d = read_json(sj)
        if d.get("status") == "ok":
            sections = [(s["start"], s["end"], s["label"]) for s in d["data"]["sections"]]
    if not sections:
        sections = [(float(t), float(min(t + 30.0, dur)), f"win{int(t // 30)}") for t in np.arange(0, dur, 30.0)]

    flat_tags = [t for group in TAGS.values() for t in group]
    from .. import models
    # keep=False, both models: a long-lived worker does not hold them from one track to the next.
    # Measured on the owner's machine (2026-11-14): loaded, the two put 8.5 GiB on the worker's commit
    # and 4.2 GiB on its working set (and 2.4 GiB on the card), which with SongFormer on the CPU lane
    # took the 31 GB machine's available RAM to nothing on the second track of a queue; loading them
    # again is about ten seconds a track.
    mulan = models.get(f"muq-mulan:{device}", lambda: MuQMuLan.from_pretrained("OpenMuQ/MuQ-MuLan-large").to(device).eval(),
                       keep=False)
    sec_out, song_sims = [], []
    with torch.no_grad():
        text_emb = mulan(texts=flat_tags)

        def tags_for(seg):
            w = torch.from_numpy(seg).unsqueeze(0).to(device)
            a = mulan(wavs=w)
            sim = mulan.calc_similarity(a, text_emb).squeeze(0).float().cpu().numpy()
            return a.squeeze(0).float().cpu().numpy(), sim

        for q in np.linspace(0.1, 0.9, 5):
            seg = _segment(y, sr, max(0.0, q * dur - 15), dur)
            if seg is not None:
                _, s = tags_for(seg)
                song_sims.append(s)
        song_sim = np.mean(song_sims, axis=0)
        for (a, b, lab) in sections:
            seg = _segment(y, sr, a, b)
            if seg is None:
                continue
            e, s = tags_for(seg)
            sec_out.append({"start": a, "end": b, "label": lab, "sims": s, "emb": e})
    del mulan, tags_for
    models.free()       # (gone before the second model loads: the two are never in memory together)

    bars = []
    bj = ctx.stage_json("beats")
    if bj.exists():
        d = read_json(bj)
        if d.get("status") == "ok":
            db = d["data"]["downbeats"]
            bars = list(zip(db[:-1], db[1:]))
    novelty = []
    if bars:
        muq = models.get(f"muq:{device}", lambda: MuQ.from_pretrained("OpenMuQ/MuQ-large-msd-iter").to(device).eval(),
                         keep=False)
        feats = []
        with torch.no_grad():
            for t0 in np.arange(0, dur, 30.0):
                seg = y[int(t0 * sr): int(min(dur, t0 + 30.0) * sr)]
                if len(seg) < sr // 2:
                    continue
                out = muq(torch.from_numpy(seg).unsqueeze(0).to(device), output_hidden_states=True)
                feats.append(out.hidden_states[10].squeeze(0).float().cpu().numpy())
        H = np.concatenate(feats, axis=0)
        fps = H.shape[0] / dur
        bar_embs = np.stack([H[int(a * fps): max(int(a * fps) + 1, int(b * fps))].mean(axis=0) for a, b in bars])
        np.save(ctx.stages_dir / "character_bar_embs.npy", bar_embs)
        Hn = bar_embs / (np.linalg.norm(bar_embs, axis=1, keepdims=True) + 1e-9)
        novelty = [0.0] + [round(float(1 - np.dot(Hn[i - 1], Hn[i])), 4) for i in range(1, len(Hn))]
        del muq
        models.free()

    identities = []
    if sec_out:
        E = np.stack([s["emb"] for s in sec_out])
        E = E / (np.linalg.norm(E, axis=1, keepdims=True) + 1e-9)
        centroids = []
        for e in E:
            best, bi = -1.0, -1
            for i, c in enumerate(centroids):
                s = float(np.dot(e, c / np.linalg.norm(c)))
                if s > best:
                    best, bi = s, i
            if best >= 0.93:
                centroids[bi] = centroids[bi] + e
                identities.append(chr(65 + bi))
            else:
                centroids.append(e.copy())
                identities.append(chr(65 + len(centroids) - 1))

    return {
        "song_tags": _grouped(song_sim),
        "sections": [{"start": s["start"], "end": s["end"], "label": s["label"], "identity": identities[i],
                      "top": {g: v[0] for g, v in _grouped(s["sims"]).items()},
                      "sims": [round(float(x), 4) for x in s["sims"]]}
                     for i, s in enumerate(sec_out)],
        "tag_list": flat_tags,
        "bar_novelty": novelty, "n_bars": len(bars), "tag_vocabulary": TAGS,
    }
