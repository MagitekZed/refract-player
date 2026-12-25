"""Check the maps against the owner-timed references. Run: uv run python scripts/references.py

Reads maps/<slug>.json (schema 1.0) and the alternates from maps/<slug>.eval.json.

- One: the double-kick gear change begins ~4:21 (Prism measured 4:31); the first ~32 s are beatless foley.
- Becoming Insane: the kick plays quarter notes while the bassline plays 16ths (the owner hears the 16ths).
- Losing My Religion: the mandolin plays 8ths over a slow kit; the show must follow the kit.
"""
from __future__ import annotations

import json
from collections import Counter
from pathlib import Path

MAPS = Path(__file__).resolve().parents[2] / "maps"


def fmt(t):
    return f"{int(t // 60)}:{t % 60:05.2f}"


def load(slug):
    p = MAPS / f"{slug}.json"
    if not p.exists():
        return None
    m = json.loads(p.read_text(encoding="utf-8"))
    ev = MAPS / f"{slug}.eval.json"
    m["alternates"] = json.loads(ev.read_text(encoding="utf-8")).get("alternates", {}) if ev.exists() else {}
    return m


def subdiv_hist(m, part, t0=0.0, t1=1e9):
    c = Counter()
    for tb in m["trajectory"]:
        if tb["end"] < t0 or tb["start"] > t1:
            continue
        pp = tb["parts"].get(part)
        if pp and pp["n"] > 0:
            c[pp["subdivision"]] += 1
    return dict(c.most_common())


def one():
    m = load("one")
    if not m:
        print("one: no map"); return
    print("== One")
    g = m["grid"]
    first_beat = g["beats"][0] if g["beats"] else None
    print(f"  intro: first beat at {fmt(first_beat) if first_beat else '-'}; no-grid spans: "
          + "; ".join(f"{fmt(s['start'])}-{fmt(s['end'])} ({s['reason']})" for s in g["no_grid_spans"]) )
    conf = g["beat_confidence"]
    early = [c for b, c in zip(g["beats"], conf) if b < 32]
    print(f"  beats before 0:32: {len(early)}, mean confidence {sum(early)/len(early):.2f}" if early else "  no beats before 0:32")
    alt_kick = (m["alternates"].get("kick@drumsep_onsets") or m["parts"].get("kick") or {}).get("events", [])
    mix_kick = (m["alternates"].get("kick@adtof_mix") or {}).get("events", [])
    cnt = lambda ev, a, b: sum(1 for t, _ in ev if a <= t < b)
    print("  kick per bar around the gear change (owner: ~4:21 = 261 s; Prism: 4:31 = 271 s):")
    print("    bar   start    ADTOF@stem n  subdiv       rate   dens | DrumSep-onsets n | ADTOF@mix n | bass subdiv | LUFS")
    for tb in m["trajectory"]:
        if 245 <= tb["start"] <= 285:
            k = tb["parts"].get("kick"); b = tb["parts"].get("bass")
            print(f"    {tb['i']:3d} {fmt(tb['start'])}  {k['n'] if k else '-':>3} {k['subdivision'] if k else '-':>12} "
                  f"{k['rate_hz'] if k else '-':>5} Hz {k['density'] if k else '-':>4} | {cnt(alt_kick, tb['start'], tb['end']):4d}             | "
                  f"{cnt(mix_kick, tb['start'], tb['end']):4d}        | {b['subdivision'] if b else '-':>8}    | {tb.get('loudness_lufs', '')}")
    # first bar where each kick source goes dense (>= 2 hits per beat) after 4:00
    primary_name = "primary(" + str(m["parts"].get("kick", {}).get("source")) + ")"
    for name, ev in ((primary_name, m["parts"].get("kick", {}).get("events", [])), ("DrumSep-onsets", alt_kick), ("ADTOF@mix", mix_kick)):
        dense = [tb for tb in m["trajectory"] if tb["start"] >= 240 and cnt(ev, tb["start"], tb["end"]) >= 2 * max(1, len(m["grid"]["bars"][tb["i"]]["beats"]))]
        if dense:
            t = dense[0]["start"]
            print(f"  first dense kick bar after 4:00 by {name:17s}: {fmt(t)}  ({t - 261:+.1f} s vs owner 4:21, {t - 271:+.1f} s vs Prism 4:31)")
    gears = [mo for mo in m["moments"] if mo["type"] in ("gear_up", "density_up") and mo["part"] == "kick"]
    for mo in gears:
        print(f"  kick {mo['type']} at {fmt(mo['time'])} bar {mo['bar']} {mo.get('detail')}")
    best = min(gears, key=lambda mo: abs(mo["time"] - 261), default=None)
    if best:
        print(f"  -> nearest kick step to 4:21: {fmt(best['time'])} ({best['time'] - 261:+.1f} s vs owner, {best['time'] - 271:+.1f} s vs Prism)")
    print(f"  kick subdivision histogram, whole song: {subdiv_hist(m, 'kick')}")


def becoming_insane():
    m = load("becoming-insane")
    if not m:
        print("becoming-insane: no map"); return
    print("== Becoming Insane")
    for part in ("kick", "bass", "other", "hihat", "snare"):
        if part in m["parts"]:
            print(f"  {part:6s} subdivision histogram: {subdiv_hist(m, part)}")
    # bars where kick is quarter and bass is 16th
    both = [tb for tb in m["trajectory"] if tb["parts"].get("kick", {}).get("subdivision") == "quarter"
            and tb["parts"].get("bass", {}).get("subdivision") in ("16th", "16th-triplet")]
    print(f"  bars with kick=quarter AND bass=16th: {len(both)} of {len(m['trajectory'])}"
          + (f"; e.g. {', '.join(fmt(tb['start']) for tb in both[:6])}" if both else ""))
    print(f"  tempo {m['grid']['tempo_global_bpm']} bpm")


def losing_my_religion():
    m = load("losing-my-religion")
    if not m:
        print("losing-my-religion: no map"); return
    print("== Losing My Religion")
    for part in ("kick", "snare", "hihat", "other", "guitar", "bass", "vocals"):
        if part in m["parts"]:
            print(f"  {part:6s} subdivision histogram: {subdiv_hist(m, part)}")
    kit_rate = [tb["parts"]["kick"]["rate_hz"] + tb["parts"]["snare"]["rate_hz"] for tb in m["trajectory"]
                if "kick" in tb["parts"] and "snare" in tb["parts"]]
    mand = [tb["parts"][p]["rate_hz"] for tb in m["trajectory"] for p in ("other", "guitar") if p in tb["parts"] and tb["parts"][p]["n"] > 0]
    if kit_rate and mand:
        import statistics
        print(f"  median kick+snare rate {statistics.median(kit_rate):.2f} Hz vs median mandolin-ish (other/guitar) rate {statistics.median(mand):.2f} Hz")
    print(f"  tempo {m['grid']['tempo_global_bpm']} bpm, {m['grid']['meter_beats_per_bar']} beats/bar")


if __name__ == "__main__":
    one(); becoming_insane(); losing_my_religion()
