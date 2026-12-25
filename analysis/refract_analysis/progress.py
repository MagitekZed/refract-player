"""How far a stage has come, read from what it says as it goes.

MuScriptor writes a song five seconds at a time and prints as it does: how many pieces the song is
(`[muscriptor] audio: 226.1s → 46 chunk(s) of 5.0s`), a line as it begins each
(`[muscriptor] mel-spec (1 × 80000 samples): 0.003s`) and `[muscriptor] generate total: ...` when
the last is written. Its time goes with the notes it writes and not with the song's length
(analysis/README.md: 18 to 22 s per thousand notes, a song between 570 and 3,100 notes a minute),
so nothing knows beforehand how long it will take, and this is what can be known as it goes. The
player's import queue paces its bar and its wait by it (rig/server/importer.ts).

Read from the package's own lines because the package says nothing else as it goes; a line it no
longer prints is a stage without pieces, and the queue paces it by its clock as it did.
"""
from __future__ import annotations

import re

_TOTAL = re.compile(r"\[muscriptor\] audio: .*?(\d+) chunk\(s\)")
_PIECE = "[muscriptor] mel-spec ("
_OVER = "[muscriptor] generate total"


class Pieces:
    """The pieces of a song a stage has finished, of how many, heard a line at a time."""

    def __init__(self) -> None:
        self.total: int | None = None
        self.begun = 0
        self.over = False

    def hear(self, line: str) -> tuple[int, int] | None:
        """(pieces finished, pieces in all) when this line moved it on; None when it did not."""
        m = _TOTAL.search(line)
        if m:
            # (a stage run again, on the CPU after the card failed, starts again from nothing)
            self.total, self.begun, self.over = int(m.group(1)), 0, False
            return (0, self.total) if self.total > 0 else None
        if not self.total or self.over:
            return None
        if _OVER in line:
            self.over = True
            return (self.total, self.total)
        if _PIECE in line:
            self.begun += 1
            # a piece begun is the one before it finished; the first begun finishes none
            if 1 < self.begun <= self.total:
                return (self.begun - 1, self.total)
        return None
