"""Print the figures the pilot report needs from a map. Run: uv run python scripts/inspect_map.py <slug> [t0 t1]

Shows: layer provenance, grid summary and no-grid spans, sections, per-part totals,
the moments, and (optionally) the per-bar trajectory between t0 and t1 seconds."""
from __future__ import annotations

import json
import sys
from pathlib import Path

MAPS = Path(__file__).resolve().parents[2] / "maps"


def fmt(t):
    return f"{int(t // 60)}:{t % 60:06.3f}"


def main():
    slug = sys.argv[1]
    t0 = float(sys.argv[2]) if len(sys.argv) > 2 else None
    t1 = float(sys.argv[3]) if len(sys.argv) > 3 else None
    m = json.loads((MAPS / f"{slug}.json").read_text(encoding="utf-8"))
    ev_path = MAPS / f"{slug}.eval.json"
    ev = json.loads(ev_path.read_text(encoding="utf-8")) if ev_path.exists() else {}
    print(f"== {m['track']['title']}  {fmt(m['track']['duration_s'])}  schema {m['schema_version']}")
    print("-- layers")
    for k, L in m["provenance"]["layers"].items():
        model = L.get("model") or {}
        name = model.get("name") if isinstance(model, dict) else model
        print(f"  {k:18s} {L.get('status'):8s} {str(L.get('device')):5s} {str(L.get('runtime_s')):>7s}s  {name or ''}"
              f"{'  [CPU fallback]' if L.get('fallback_from_cuda') else ''}{('  ' + L['error'][:120]) if L.get('error') else ''}")
    g = m["grid"]
    print(f"-- grid: {len(g['beats'])} beats, {len(g['downbeats'])} downbeats, {len(g['bars'])} bars, "
          f"{g['tempo_global_bpm']} bpm, {g['meter_beats_per_bar']} beats/bar, meter hist {g['meter_histogram']}")
    if g["beats"]:
        print(f"   first beat {fmt(g['beats'][0])}, first downbeat {fmt(g['downbeats'][0]) if g['downbeats'] else '-'}, "
              f"beat conf min {min(g['beat_confidence']):.2f} mean {sum(g['beat_confidence'])/len(g['beat_confidence']):.2f}")
    for s in g["no_grid_spans"]:
        print(f"   no grid {fmt(s['start'])}-{fmt(s['end'])}: {s['reason']}")
    low = [b for b in g["bars"] if not b["has_grid"]]
    if low:
        print(f"   bars without grid: {len(low)} (first {fmt(low[0]['start'])}, last {fmt(low[-1]['end'])})")
    # tempo changes between bars
    prev = None
    for b in g["bars"]:
        if b["tempo_bpm"] and prev and abs(b["tempo_bpm"] - prev) > 8:
            print(f"   tempo step at bar {b['i']} {fmt(b['start'])}: {prev} -> {b['tempo_bpm']} bpm")
        prev = b["tempo_bpm"] or prev
    print("-- structure")
    for s in m["structure"]["sections"]:
        tags = s.get("tags") or {}
        print(f"   {fmt(s['start'])}-{fmt(s['end'])} bars {s['bar_start']:3d}-{s['bar_end']:3d} {s['label']:11s} "
              f"{s.get('identity', '')}  {tags.get('energy', ['', 0])[0]} / {tags.get('mood', ['', 0])[0]}")
    print("-- parts")
    for k, p in m["parts"].items():
        n = len(p.get("events") or p.get("notes") or [])
        print(f"   {k:8s} {n:6d} {p['kind']:10s} {p.get('source')}")
    print("   alternates (eval sidecar):", ", ".join(f"{k}({len(v.get('events') or v.get('notes') or [])})" for k, v in ev.get("alternates", {}).items()))
    if m["provenance"].get("muscriptor", {}).get("instruments"):
        print("   muscriptor instruments:", m["provenance"]["muscriptor"]["instruments"])
    if m["provenance"].get("absent_parts"):
        print("   absent (bleed):", m["provenance"]["absent_parts"])
    if m.get("loudness"):
        print(f"-- loudness integrated {m['loudness']['integrated_lufs']} LUFS")
    if m.get("harmony"):
        print(f"-- key {m['harmony']['key']}")
    if m.get("character"):
        print("-- song tags:", {g_: v[0] for g_, v in m["character"]["song_tags"].items()})
    print(f"-- moments ({len(m['moments'])})")
    for mo in m["moments"]:
        if t0 is not None and not (t0 - 10 <= mo["time"] <= (t1 or 1e9) + 10):
            continue
        print(f"   {fmt(mo['time'])} bar {mo['bar']:3d} {mo['type']:12s} {str(mo['part']):8s} conf {mo.get('confidence', '')} {mo.get('detail', '')} {mo.get('section', '')}")
    if t0 is not None:
        print(f"-- trajectory {fmt(t0)}-{fmt(t1)}")
        parts = [p for p in ("kick", "snare", "hihat", "toms", "cymbals", "bass", "guitar", "piano", "other", "vocals") if p in m["parts"]]
        print("   bar  start     lufs  " + " ".join(f"{p[:5]:>13s}" for p in parts))
        for tb in m["trajectory"]:
            if tb["end"] < t0 or tb["start"] > t1:
                continue
            cells = []
            for p in parts:
                pp = tb["parts"].get(p)
                cells.append(f"{pp['n']:3d} {pp['subdivision'][:6]:>6s} {pp['density']:3.1f}" if pp else " " * 13)
            print(f"   {tb['i']:4d} {fmt(tb['start'])} {str(tb.get('loudness_lufs', '')):>6s}  " + " ".join(cells))


if __name__ == "__main__":
    main()
