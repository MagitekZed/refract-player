"""What a new computer meets first: the models to download (fetch.py), a card PyTorch has no code for, a song ffmpeg
cannot read, and the settings where there are none.

    cd analysis && uv run python -m unittest discover -s tests -v

Nothing is downloaded here and no model runs.
"""
from __future__ import annotations

import contextlib
import io
import json
import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from refract_analysis import audio, cli, config, fetch, models
from refract_analysis.stages import PROFILES


def said(run) -> tuple[int, str]:
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        code = run()
    return code, out.getvalue()


class TheModels(unittest.TestCase):
    def test_each_profile_downloads_what_its_stages_load_and_no_more(self):
        keys = {p: [it.key for it in fetch.items(p)] for p in ("medium", "lean", "dev")}
        self.assertEqual(keys["medium"], ["muscriptor", "demucs", "beats", "songformer", "mulan", "muq", "xlm-roberta"])
        self.assertEqual(keys["lean"], keys["medium"])
        self.assertEqual(keys["dev"], ["muscriptor", "demucs", "beats"], "it runs neither structure nor character")
        self.assertNotIn("structure", PROFILES["dev"]["stages"])
        self.assertEqual([fetch.items(p)[0].files[0][0] for p in ("medium", "dev")], ["MuScriptor/muscriptor-medium", "MuScriptor/muscriptor-small"])
        for it in fetch.items("medium"):
            self.assertTrue(it.licence and it.page.startswith("https://") and it.mb > 0, it.key)
            self.assertTrue(it.files or (it.here and it.fetch), it.key)

    def fetched(self, access: str, broken: tuple[str, ...] = ()) -> tuple[int, str, list[str]]:
        have: set[str] = set()

        def one(it):
            if it.key in broken:
                raise OSError("the line went dead")
            have.add(it.key)
        with mock.patch.object(fetch, "is_here", lambda it: it.key in have), mock.patch.object(fetch, "access", lambda repo: access), \
                mock.patch.object(fetch, "_fetch_one", one), mock.patch.object(config, "local_option", lambda *a, **k: None):
            code, text = said(lambda: fetch.cmd_models(fetch=True))
        return code, text, sorted(have)

    def test_one_that_waits_for_the_person_does_not_hold_up_the_others(self):
        code, text, have = self.fetched("ok")
        self.assertEqual((code, len(have)), (0, 7))
        for state in ("login", "accept"):
            code, text, have = self.fetched(state)
            self.assertEqual((code, len(have)), (3, 6), state)
            self.assertIn("https://huggingface.co/MuScriptor/muscriptor-medium", text)
        code, text, have = self.fetched("ok", ("mulan",))
        self.assertEqual((code, len(have)), (1, 6))
        self.assertIn("the line went dead", text)
        self.assertEqual(self.fetched("login", ("mulan",))[0], 3, "the person first")

    def test_the_way_to_the_notes_model_reaches_the_person_whole(self):
        whole = fetch.gated_help("MuScriptor/muscriptor-medium")
        self.assertLess(len(f"RuntimeError: {whole}"), cli.ERROR_LENGTH)

        class ModelDownloadError(Exception):
            pass
        from refract_analysis.stages import notes_muscriptor
        fake = SimpleNamespace(TranscriptionModel=SimpleNamespace(load_model=mock.Mock(side_effect=ModelDownloadError("a page of words"))))
        with mock.patch.dict("sys.modules", {"muscriptor": fake}):
            with self.assertRaisesRegex(RuntimeError, "accepted its licence"):
                notes_muscriptor.load("medium", "cpu")
            fake.TranscriptionModel.load_model.side_effect = ValueError("something else")
            with self.assertRaises(ValueError):
                notes_muscriptor.load("medium", "cpu")


class TheComputer(unittest.TestCase):
    def test_a_card_pytorch_has_no_code_for(self):
        builds = ["sm_75", "sm_80", "sm_86", "sm_90", "sm_100", "sm_120", "gencode"]
        for card, old in {(6, 1): True, (7, 0): True, (7, 5): False, (8, 6): False, (8, 9): False, (9, 0): False, (12, 0): False}.items():
            self.assertEqual(models.too_old(card, builds), old, card)
        self.assertFalse(models.too_old((6, 1), []), "a build that does not say is not judged")
        with mock.patch.object(models, "card_too_old", return_value=True):
            self.assertEqual(cli.lane_of("separate4", "auto"), "cpu")

    def test_settings_where_there_are_none(self):
        with tempfile.TemporaryDirectory() as d:
            local = Path(d) / "tracks.local.json"
            with mock.patch.object(config, "TRACKS_LOCAL", local), mock.patch.object(config, "TRACKS_LOCAL_LEGACY", Path(d) / "none.json"), \
                    mock.patch.dict(os.environ):
                os.environ.pop("REFRACT_WORK_DIR", None)
                self.assertEqual(config.work_root(), Path.home() / "RefractSongs")
                self.assertEqual(config.load_config()["tracks"], {})
                # (as Windows' own editor may save it)
                local.write_bytes(b"\xef\xbb\xbf" + json.dumps({"work_dir": "D:/Songs", "profile": "dev"}).encode())
                self.assertEqual((config.work_root(), config.local_option("profile")), (Path("D:/Songs"), "dev"))
                os.environ["REFRACT_WORK_DIR"] = "E:/Else"
                self.assertEqual(config.work_root(), Path("E:/Else"))
                # (one that does not read is not gone past: it may be what keeps the heavy analysis off)
                local.write_text('{ "work_dir": "D:\\Songs", "profile": "dev" }'.replace("\\\\", "\\"), encoding="utf-8")
                with self.assertRaises(SystemExit) as e:
                    config.load_config()
                self.assertIn("forward slashes", str(e.exception))

    def test_no_ffmpeg_and_a_file_that_is_no_song_say_so(self):
        with tempfile.TemporaryDirectory() as d:
            src, dst = Path(d) / "not a song.mp3", Path(d) / "out" / "mix.wav"
            src.write_bytes(b"words")
            with mock.patch.object(audio.shutil, "which", return_value=None):
                with self.assertRaisesRegex(RuntimeError, "ffmpeg is not installed"):
                    audio.decode_to_wav(src, dst)
            gone = SimpleNamespace(returncode=1, stderr="chatter\nInvalid data found\n")
            with mock.patch.object(audio.shutil, "which", return_value="ffmpeg"), mock.patch.object(audio.subprocess, "run", return_value=gone):
                with self.assertRaisesRegex(RuntimeError, "could not read not a song.mp3: Invalid data found"):
                    audio.decode_to_wav(src, dst)
            self.assertFalse(dst.exists())


class TheCheck(unittest.TestCase):
    """`refract check`: what it says is in the way, and its answer, which the setup goes by."""
    GOOD = {"card": {"name": "RTX", "gb": 12.0, "too_old": False}, "ram_gb": 32, "ffmpeg": "f", "ffprobe": "f", "work_dir": "D:/Songs", "free_gb": 100.0,
            "profile": None, "profiles": sorted(PROFILES), "notes_repo": "MuScriptor/muscriptor-medium", "notes_model": "here", "missing_models": []}

    def check(self, **other) -> tuple[int, str]:
        with mock.patch.object(fetch, "look", return_value={**self.GOOD, **other}):
            return said(fetch.cmd_check)

    def test_ready(self):
        code, text = self.check()
        self.assertEqual(code, 0)
        self.assertIn("Ready to analyse songs.", text)
        self.assertEqual(self.check(card=None)[0], 0, "slow, and not in the way")
        self.assertIn("update its driver", self.check(card=None)[1])
        self.assertNotIn("advised", self.check(ram_gb=16, profile="dev")[1], "the lighter analysis is on already")
        self.assertIn('"profile": "dev"', self.check(ram_gb=16)[1])

    def test_not_ready_and_why(self):
        for other, words in (({"missing_models": ["SongFormer"]}, "not downloaded yet: SongFormer"), ({"notes_model": "login"}, "accepted its licence"),
                             ({"free_gb": None}, "a drive that is not there"), ({"ffmpeg": None}, "ffmpeg is not found"),
                             ({"card": {"broken": "OSError: c10.dll"}}, "Visual C++"), ({"profile": "light"}, "is none there is")):
            code, text = self.check(**other)
            self.assertEqual(code, 1, words)
            self.assertRegex(text, r"NO +.*" + words)
            self.assertIn("Not ready yet", text)

    def test_the_songs_folder_on_a_drive_that_is_gone_and_a_pytorch_that_does_not_start(self):
        unused = next(c for c in "QRSTUVWXYZBA" if not Path(f"{c}:/").exists())
        gone = mock.Mock(is_available=mock.Mock(side_effect=OSError("c10.dll")))
        with mock.patch.dict("sys.modules", {"torch": SimpleNamespace(cuda=gone)}), mock.patch.object(config, "work_root", return_value=Path(f"{unused}:/nowhere/Songs")), \
                mock.patch.object(fetch, "is_here", return_value=True):
            f = fetch.look()
        self.assertEqual((f["free_gb"], "c10.dll" in f["card"]["broken"], f["missing_models"]), (None, True, []))

    def test_a_token_that_may_not_read_gated_models_is_a_matter_of_signing_in(self):
        from huggingface_hub.errors import HfHubHTTPError
        for status, answer in ((403, "login"), (401, "login"), (500, "offline")):
            e = HfHubHTTPError("no", response=mock.Mock(status_code=status, headers={}, request=mock.Mock()))
            with mock.patch("huggingface_hub.get_token", return_value="x"), mock.patch("huggingface_hub.HfApi.auth_check", side_effect=e):
                self.assertEqual(fetch.access("a/b"), answer)

    def test_the_beat_models_place_is_the_one_torch_keeps(self):
        import torch
        from refract_analysis.stages.beats import checkpoint_path
        self.assertEqual(checkpoint_path(), Path(torch.hub.get_dir()) / "checkpoints" / "beat_this-final0.ckpt")


class ASongThatCannotBeRead(unittest.TestCase):
    def test_nothing_after_it_runs_and_its_reason_is_the_answer(self):
        for lanes in (False, True):
            ran: list[str] = []

            def runner(ctx, stage, device, fallback_from=None, stage_env=None):
                ran.append(stage)
                ok = stage != "prepare"
                return {"stage": stage, "status": "ok" if ok else "failed", "device": "cpu", "runtime_s": 0, "error": None if ok else "RuntimeError: ffmpeg is not installed"}
            ctx = SimpleNamespace(slug="s", title="S", source_sha256="x" * 12, work_dir=Path("."))
            plan = [{"stage": s, "action": "run", "reason": "missing"} for s in ("prepare", "beats", "loudness")]
            with mock.patch.object(cli, "plan_track", return_value=plan), mock.patch.object(cli, "_spawn_stage", runner), \
                    mock.patch.object(cli, "assemble_track", side_effect=AssertionError("no map of nothing")):
                with contextlib.redirect_stdout(io.StringIO()), self.assertRaises(RuntimeError) as e:
                    cli.run_track(ctx, [], "cpu", None, None, "medium", lanes={"gpu": runner, "cpu": runner} if lanes else None)
            self.assertEqual((str(e.exception), ran), ("ffmpeg is not installed", ["prepare"]), f"lanes {lanes}")


class OneMoreTryOnTheProcessor(unittest.TestCase):
    def test_it_is_the_processors_lane_that_makes_it(self):
        def card(ctx, stage, device, stage_env=None, fallback_from=None):
            self.assertNotEqual(device, "cpu", "its process sees the card, and the separator takes the card it sees")
            return {"status": "failed", "oom": True, "error": "CUDA out of memory"}
        lane = mock.Mock(return_value={"status": "ok", "device": "cpu"})
        with contextlib.redirect_stdout(io.StringIO()):
            rec = cli._run_one(SimpleNamespace(), {"stage": "separate4", "reason": "missing"}, "cuda", card, False, None, None, cpu_runner=lane)
        self.assertEqual((rec["status"], lane.call_args.args[1:]), ("ok", ("separate4", "cpu")))


if __name__ == "__main__":
    unittest.main()
