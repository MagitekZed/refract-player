"""Does the kit-source selector pick what the references say, with the owner's verdicts switched off?

usage: python scripts/selector_check.py [slug ...]

For every track that has a reference (a tab comparison under <entry>/reference/tab-comparison.json,
or an owner call written into REFERENCE_CALLS below) the map is assembled with REFRACT_NO_VERDICTS=1
and the selector's choice per piece is set against the reference: the F1 of the chosen source, the
best source and its F1, and the selector's confidence and tier. Nothing is written to maps/.
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ["REFRACT_NO_VERDICTS"] = "1"
from refract_analysis.config import track_context  # noqa: E402
from refract_analysis.songmap import assemble, KIT_PIECES  # noqa: E402

# owner calls by ear where there is no tab (source the owner named, or "none" for a lane that should not be trusted)
REFERENCE_CALLS = {
    # hihat: the owner first preferred the DrumSep lane, then on a second listen (2026-11-07, evening)
    # confirmed the shaker plays 8ths with the in-between shake not a note: MuScriptor's reading
    "in-da-club": {"hihat": "muscriptor", "cymbals": "none", "toms": "none"},
}


def main() -> None:
    slugs = sys.argv[1:] or ["one", "amaranth", "in-da-club"]
    right = total = 0
    for slug in slugs:
        ctx = track_context(slug)
        ref_path = Path(ctx.work_dir) / "reference" / "tab-comparison.json"
        tab = json.loads(ref_path.read_text(encoding="utf-8"))["results"] if ref_path.exists() else None
        calls = REFERENCE_CALLS.get(slug, {})
        m, _ev = assemble(ctx, json.loads((Path(__file__).resolve().parents[2] / "maps" / f"{slug}.json").read_text(encoding="utf-8"))["track"]["analysis_profile"])
        sel = m["provenance"]["kit_source_selection"]
        print(f"\n== {slug} ({m['track']['analysis_profile']}; verdicts off)")
        print(f"{'piece':8s} {'chosen':20s} {'conf':>5s} {'tier':9s} {'F1':>5s}  {'best by reference':20s} {'F1':>5s}  verdict   densities (hits/beat)")
        for piece in KIT_PIECES:
            if piece not in sel:
                continue
            s = sel[piece]
            chosen, conf, tier = s["chosen"], s.get("confidence"), s.get("tier")
            if piece not in m["parts"]:
                chosen, tier = "(absent)", "prior"
            dens = ", ".join(f"{k} {v['per_beat']}{'' if v['plausible'] else '!'}" for k, v in s["scores"].items())
            if tab and piece in tab and tab[piece].get("song"):
                row = tab[piece]["song"]
                cands = {k: v["f1"] for k, v in row.items() if k != "map"}
                best = max(cands, key=cands.get)
                f1 = cands.get(chosen, float("nan"))
                ok = f1 >= cands[best] - 0.05 or (tier == "prior" and cands[best] < 0.5)
                verdict = "ok" if ok else "WRONG"
                print(f"{piece:8s} {chosen:20s} {str(conf):>5s} {tier:9s} {f1:5.2f}  {best:20s} {cands[best]:5.2f}  {verdict:8s}  {dens}")
            elif piece in calls:
                want = calls[piece]
                ok = (want == "none" and tier == "prior") or chosen == want or chosen.startswith(want + "-")
                verdict = "ok" if ok else "WRONG"
                print(f"{piece:8s} {chosen:20s} {str(conf):>5s} {tier:9s} {'':5s}  {('owner: ' + want):20s} {'':5s}  {verdict:8s}  {dens}")
            else:
                print(f"{piece:8s} {chosen:20s} {str(conf):>5s} {tier:9s} {'':5s}  {'(no reference)':20s} {'':5s}  {'':8s}  {dens}")
                continue
            total += 1
            right += ok
    print(f"\n{right}/{total} lanes with a reference picked right (or correctly tiered prior)")


if __name__ == "__main__":
    main()
