"""A song's separated parts go once its map is written, and are made again where a stage reads them again (cache.py).

    cd analysis && uv run python -m unittest discover -s tests -v

No model runs: the stages are stand-ins that write the files and the records a real one would.
"""
from __future__ import annotations

import contextlib
import importlib
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from refract_analysis import cache, cli, config
from refract_analysis.config import TrackContext
from refract_analysis.stages import PROFILES

STAGES = PROFILES["medium"]["stages"]
READ_STEMS = ["drums_adtof", "notes_muscriptor_vocals", "notes_basicpitch", "loudness", "harmony", "voice"]


class Song(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        root = Path(self.dir.name)
        self.ctx = TrackContext(slug="song", title="Song", audio_path=root / "song.mp3", work_dir=root / "song", models_dir=root / "models", source_sha256="a" * 64)
        self.ctx.ensure_dirs()
        self.ctx.write_marker()
        self.ctx.mix_wav.write_bytes(b"m" * 1000)
        self.clock = 0
        self.ran: list[str] = []
        self.fail: set[str] = set()
        self.settings: dict = {"tracks": {}, "work_dir": str(root)}
        p = mock.patch.object(config, "load_config", lambda: self.settings)
        p.start()
        self.addCleanup(p.stop)

    def stage(self, ctx, stage, device, fallback_from=None, stage_env=None):
        """A stage as run_stage runs it: its files, its record with the inputs it saw."""
        self.ran.append(stage)
        self.clock += 1
        mod = importlib.import_module(f"refract_analysis.stages.{stage}")
        rec = {"stage": stage, "model": getattr(mod, "MODEL", None), "stage_version": getattr(mod, "VERSION", 1), "source_sha256": ctx.source_sha256,
               "inputs": cache.input_stamps(ctx, stage), "status": "ok", "device": "cpu", "runtime_s": 1, "finished_at": f"t{self.clock}", "data": {}}
        if stage in self.fail:
            rec.update(status="failed", error="it broke")
        elif stage == "separate4":
            for n in ("vocals", "drums", "bass", "other"):
                p = ctx.stem("htdemucs_ft", n)
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_bytes(b"s" * 1000)
            rec["data"] = {"stems": {n: "wherever it was" for n in ("vocals", "drums", "bass", "other")}}
        elif stage in READ_STEMS:
            self.assertFalse(cache.stems_gone(ctx, "separate4"), f"{stage} reads the parts")
        ctx.stage_json(stage).write_text(json.dumps(rec), encoding="utf-8")
        return rec

    def run_track(self, stages=STAGES, force=None, tidy=True, lanes=False, **more):
        self.ran = []
        run = {"gpu": self.stage, "cpu": self.stage} if lanes else None
        # (whether a record's data is whole is each stage's own matter, and not this test's)
        with mock.patch.object(cli, "_spawn_stage", self.stage), mock.patch.object(cli, "assemble_track", return_value={"map": "m.json"}) as made, \
                contextlib.redirect_stdout(io.StringIO()) as out:
            for s in STAGES:
                mod = importlib.import_module(f"refract_analysis.stages.{s}")
                if hasattr(mod, "is_stale"):
                    p = mock.patch.object(mod, "is_stale", lambda ctx, data: False)
                    p.start()
                    self.addCleanup(p.stop)
            result = cli.run_track(self.ctx, list(stages), "cpu", force, None, "medium", tidy=tidy, lanes=run, **more)
        self.made, self.out = made.called, out.getvalue()
        return result

    @property
    def stems(self) -> int:
        return len(list(self.ctx.stems_dir.rglob("*.wav")))


class Tidied(Song):
    def test_the_parts_go_and_the_song_stays_whole(self):
        for lanes in (False, True):
            self.setUp()
            self.run_track(lanes=lanes)
            self.assertEqual((sorted(self.ran), self.stems), (sorted(STAGES), 0))
            self.assertIn("its parts cleared, 0 MB", self.out)
            self.assertTrue(self.ctx.mix_wav.exists() and self.ctx.marker.exists())
            self.assertEqual(len(list(self.ctx.stages_dir.glob("*.json"))), len(STAGES))
            # added again, or tried again: nothing runs, the map is made from the records
            self.run_track(lanes=lanes)
            self.assertEqual((self.ran, self.made, self.stems), ([], True, 0))

    def test_they_stay_where_a_stage_failed_and_go_when_it_has_run(self):
        self.fail = {"harmony"}
        self.run_track()
        self.assertEqual(self.stems, 4)
        self.fail = set()
        self.run_track()
        self.assertEqual((self.ran, self.stems), (["harmony"], 0))

    def test_they_stay_on_a_pause_on_a_dry_run_where_asked_and_for_an_eval_track(self):
        stop = Path(self.dir.name) / "stop"

        def then_stop(ctx, stage, *a, **k):
            rec = self.stage(ctx, stage, *a, **k)
            if stage == "beats":
                stop.write_text("x")
            return rec
        with mock.patch.object(cli, "_spawn_stage", then_stop), mock.patch.object(cli, "assemble_track"), contextlib.redirect_stdout(io.StringIO()):
            self.assertTrue(cli.run_track(self.ctx, list(STAGES), "cpu", None, None, "medium", tidy=True, stop_file=stop)["paused"])
        self.assertEqual(self.stems, 4)
        self.run_track(dry_run=True)
        self.assertEqual((self.ran, self.stems), ([], 4))
        self.run_track(tidy=False)
        self.assertEqual(self.stems, 4)
        self.settings["tracks"] = {"song": {"title": "Song", "audio": "x"}}
        self.run_track()
        self.assertEqual(self.stems, 4, "an eval track's stages are made again and again")


class ReadAgain(Song):
    def test_a_stage_that_reads_them_has_them_made_first_and_the_rest_stands(self):
        for lanes in (False, True):
            for stages in (STAGES, ["loudness"]):
                self.setUp()
                self.run_track()
                was = cache.stage_record(self.ctx, "separate4")["finished_at"]
                self.run_track(stages, force=["loudness"], lanes=lanes)
                self.assertEqual((self.ran, self.stems), (["separate4", "loudness"], 0), (lanes, len(stages)))
                now = cache.stage_record(self.ctx, "separate4")
                self.assertEqual(now["finished_at"], was)
                self.assertNotEqual(now["files_made_at"], was)
                # (what the loudness is read for, the voice, is made again the next time, and the parts for it)
                self.run_track(lanes=lanes)
                self.assertEqual(self.ran, ["separate4", "voice"])
                self.run_track(lanes=lanes)
                self.assertEqual(self.ran, [])

    def test_a_stage_that_does_not_read_them_leaves_them_be(self):
        self.run_track()
        self.run_track(["structure"], force=["structure"])
        self.assertEqual(self.ran, ["structure"])

    def test_one_file_gone_is_all_of_them_gone(self):
        self.run_track(tidy=False)
        self.assertEqual(cache.parts_wanted(self.ctx, ["harmony"]), [])
        self.ctx.stem("htdemucs_ft", "drums").unlink()
        self.assertEqual(cache.parts_wanted(self.ctx, ["harmony"]), ["separate4"])
        self.assertEqual(cache.parts_wanted(self.ctx, ["harmony", "separate4"]), [], "it runs already")

    def test_a_separation_asked_for_anew_is_a_new_one(self):
        self.run_track()
        was = cache.stage_record(self.ctx, "separate4")["finished_at"]
        self.run_track(force=["separate4"])
        self.assertNotEqual(cache.stage_record(self.ctx, "separate4")["finished_at"], was)


class TheCommand(Song):
    def tidy(self, key: str) -> str:
        with mock.patch.object(cli, "work_root", return_value=Path(self.dir.name)), contextlib.redirect_stdout(io.StringIO()) as out:
            cli.main(["cache", "tidy", key])
        return out.getvalue()

    def test_songs_already_there(self):
        self.run_track(tidy=False)
        self.settings["tracks"] = {"song": {}}
        self.assertIn("0 songs", self.tidy("all"))
        self.settings["tracks"] = {}
        rec = cache.stage_record(self.ctx, "voice")
        self.ctx.stage_json("voice").unlink()
        self.assertIn("0 songs", self.tidy("song"))
        self.assertEqual(self.stems, 4, "not read through yet")
        self.ctx.stage_json("voice").write_text(json.dumps(rec), encoding="utf-8")
        self.assertIn("1 songs", self.tidy("all"))
        self.assertEqual((self.stems, self.ctx.mix_wav.exists()), (0, True))

    def test_who_asks_for_it(self):
        """The player's import and `refract analyze` tidy; `refract run` (the eval tracks) does not, nor does anyone told to keep them."""
        from refract_analysis import worker
        song = Path(self.dir.name) / "song.mp3"
        song.write_bytes(b"x")
        for req, kept, want in (({"cmd": "analyze"}, None, True), ({"cmd": "analyze", "keep_stems": True}, None, False), ({"cmd": "analyze"}, True, False), ({"cmd": "run"}, None, False)):
            with mock.patch.object(worker, "run_track", return_value={}) as run, mock.patch.object(worker, "local_option", lambda n, d=None: kept if n == "keep_stems" else d), \
                    mock.patch.object(worker, "work_root", return_value=Path(self.dir.name)), mock.patch.object(worker, "track_context", return_value=self.ctx):
                worker.handle({**req, "file": str(song), "slug": "song", "lanes": False}, "cpu", None)
            self.assertEqual(run.call_args.kwargs["tidy"], want, (req, kept))
        for argv, kept, want in ((["analyze", str(song)], None, True), (["analyze", str(song), "--keep-stems"], None, False), (["analyze", str(song)], True, False), (["run", "song"], None, False)):
            with mock.patch.object(cli, "run_track") as run, mock.patch.object(cli, "local_option", lambda n, d=None: kept if n == "keep_stems" else d), \
                    mock.patch.object(cli, "work_root", return_value=Path(self.dir.name)), mock.patch.object(cli, "track_context", return_value=self.ctx), contextlib.redirect_stdout(io.StringIO()):
                cli.main(argv)
            self.assertEqual(run.call_args.kwargs["tidy"], want, (argv, kept))


if __name__ == "__main__":
    unittest.main()
