"""Import a Beat Saber map's lighting lane as reference choreography for one of our song maps.

    python -I analysis/scripts/import_beatsaber.py <slug> <map.zip> --id 3f38 [--offset -1.94] [--difficulty Expert.dat]

Reads the map zip (Info.dat + the difficulty with the most notes, v2 format), converts the mapper's beat clock to
seconds with the map's BPM, finds the constant offset between the map's audio and ours by matching the map's
notes to our kick and snare onsets (a 10 ms search over +-15 s, refined to 2 ms, with a drift check per quarter),
and writes maps/<slug>.ref-lights.json: the light events per group and the ring / laser-speed controls on OUR
clock. The zip and its audio stay in the work dir; only the event lane (the mapper's timing, no audio) is written.
docs/SHOW-LANGUAGE.md, "Reference choreography data", says why.
"""
from __future__ import annotations

import argparse
import bisect
import io
import json
import os
import sys
import zipfile

REPO = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))

# Beat Saber v2 basic event types (environment lights and controls)
GROUPS = [(0, "back", "back lasers"), (1, "ring", "ring lights"), (2, "left", "left lasers"), (3, "right", "right lasers"), (4, "centre", "centre lights")]
CONTROLS = {5: "boost", 8: "ring-spin", 9: "ring-zoom", 12: "left-speed", 13: "right-speed"}


def load_map(zip_path: str, difficulty: str | None):
    z = zipfile.ZipFile(zip_path)
    names = z.namelist()
    info = json.loads(z.read(next(n for n in names if n.lower() == "info.dat")).decode("utf-8-sig"))
    diffs = []
    for n in names:
        if n.lower().endswith(".dat") and n.lower() != "info.dat":
            d = json.loads(z.read(n).decode("utf-8-sig"))
            if "_events" not in d:
                continue  # v3 maps (basicBeatmapEvents + groups) are not handled yet
            diffs.append((n, d))
    if not diffs:
        sys.exit("no v2 difficulty file with _events in the zip")
    if difficulty:
        pick = next(((n, d) for n, d in diffs if n == difficulty), None)
        if not pick:
            sys.exit(f"difficulty {difficulty} not in {[n for n, _ in diffs]}")
    else:
        pick = max(diffs, key=lambda nd: len(nd[1].get("_notes", [])))
    return info, pick[0], pick[1]


def onsets(song_map) -> list[float]:
    out: list[float] = []
    for lane in ("kick", "snare"):
        p = song_map["parts"].get(lane)
        if p:
            out += [e[0] for e in p["events"]]
    return sorted(out)


def score(times: list[float], ons: list[float], delta: float, win: float = 0.04) -> float:
    s = 0.0
    for t in times:
        tt = t + delta
        i = bisect.bisect_left(ons, tt)
        best = min((abs(ons[j] - tt) for j in (i - 1, i) if 0 <= j < len(ons)), default=1.0)
        if best < win:
            s += 1 - best / win
    return s


def align(note_times: list[float], ons: list[float]):
    coarse = max(((score(note_times, ons, dl / 100), dl / 100) for dl in range(-1500, 1501)), key=lambda x: x[0])
    fine = max(((score(note_times, ons, coarse[1] + f / 500), coarse[1] + f / 500) for f in range(-10, 11)), key=lambda x: x[0])
    quarters = []
    q = max(1, len(note_times) // 4)
    for k in range(4):
        part = note_times[k * q:(k + 1) * q]
        if not part:
            continue
        qc = max(((score(part, ons, fine[1] + dl / 200), fine[1] + dl / 200) for dl in range(-100, 101)), key=lambda x: x[0])
        quarters.append({"offset_s": round(qc[1], 3), "matched": round(qc[0] / len(part), 2)})
    return round(fine[1], 3), round(fine[0] / max(1, len(note_times)), 2), quarters


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("slug")
    ap.add_argument("zip")
    ap.add_argument("--id", required=True, help="the BeatSaver map id (for attribution and the URL)")
    ap.add_argument("--offset", type=float, default=None, help="skip the search and use this offset (seconds, ours = theirs + offset)")
    ap.add_argument("--difficulty", default=None)
    ap.add_argument("--out", default=None)
    a = ap.parse_args()

    song_map = json.load(io.open(os.path.join(REPO, "maps", f"{a.slug}.json"), encoding="utf-8"))
    info, dname, d = load_map(a.zip, a.difficulty)
    bpm = float(info["_beatsPerMinute"])
    to_s = lambda b: b * 60.0 / bpm  # noqa: E731
    notes = sorted(set(round(to_s(n["_time"]), 4) for n in d.get("_notes", [])))
    if a.offset is None:
        if not notes:
            sys.exit("the map has no notes to align with; pass --offset")
        offset, matched, quarters = align(notes, onsets(song_map))
        method = "map notes matched to our kick+snare onsets within 40 ms; 10 ms search over +-15 s refined to 2 ms"
    else:
        offset, matched, quarters, method = a.offset, None, [], "given on the command line"
    dur = float(song_map["track"]["duration_s"])
    gi = {t: i for i, (t, _, _) in enumerate(GROUPS)}
    events, controls = [], []
    for e in sorted(d["_events"], key=lambda e: e["_time"]):
        t = round(to_s(e["_time"]) + offset, 3)
        if t < -0.5 or t > dur + 0.5:
            continue
        ty = e["_type"]
        if ty in gi:
            events.append([t, gi[ty], int(e["_value"])])
        elif ty in CONTROLS:
            controls.append([t, CONTROLS[ty], int(e["_value"])])
    out = {
        "schema_version": "ref-lights-0.1",
        "slug": a.slug,
        "_about": "A Beat Saber map's lighting lane on this song map's clock, as reference choreography (docs/SHOW-LANGUAGE.md). events: [t s, group index, value]; value 0 off, 1-3 blue on/flash/fade, 5-7 red on/flash/fade, 9-11 white on/flash/fade. controls: [t s, kind, value] for ring-spin, ring-zoom, left-speed and right-speed (0-9) and boost.",
        "source": {
            "kind": "beatsaver", "id": a.id, "url": f"https://beatsaver.com/maps/{a.id}",
            "song": f"{info.get('_songAuthorName', '')} - {info.get('_songName', '')}".strip(" -"),
            "mapper": info.get("_levelAuthorName", ""), "difficulty": dname, "map_version": d.get("_version"),
            "bpm": bpm, "events": len(d["_events"]), "notes": len(d.get("_notes", [])),
        },
        "alignment": {"offset_s": offset, "method": method, "notes_matched": matched, "quarters": quarters},
        "groups": [{"id": g, "name": name} for _, g, name in GROUPS],
        "events": events,
        "controls": controls,
    }
    out_path = a.out or os.path.join(REPO, "maps", f"{a.slug}.ref-lights.json")
    io.open(out_path, "w", encoding="utf-8", newline="\n").write(json.dumps(out, separators=(",", ":")) + "\n")
    print(f"{out_path}: {len(events)} light events, {len(controls)} controls; offset {offset:+.3f} s, notes matched {matched}; quarters {quarters}")


if __name__ == "__main__":
    main()
