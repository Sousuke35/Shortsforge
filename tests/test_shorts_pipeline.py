import sys
import types
import tempfile
import wave
import unittest
from pathlib import Path
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from tools.shorts_pipeline import (
    cadence_allows_publish,
    cadence_hours,
    choose_format,
    parse_model_json,
    apply_generated_story,
    sanitize_youtube_title,
    synthesize_piper_lines,
    merge_metrics,
    scheduled_publish_time,
    video_rate,
)


class AdaptivePublishingTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 19, 17, 0, tzinfo=timezone.utc)

    def make_video(self, genre, locale, age_days, rate):
        return {
            "id": f"{genre}-{locale}-{age_days}-{rate}",
            "genre": genre,
            "locale": locale,
            "publishedAt": (self.now - timedelta(days=age_days)).isoformat(),
            "views": int(age_days * rate),
            "likes": 0,
            "comments": 0,
        }

    def test_explores_least_tested_genre_language_pair(self):
        state = {
            "recentVideos": [
                self.make_video("mystery", "en", 1, 100),
                self.make_video("mystery", "en", 2, 100),
            ]
        }
        genre, locale = choose_format(state, self.now)
        self.assertIn(genre, ("mystery", "horror", "friendship", "betrayal"))
        self.assertIn(locale, ("en", "tr"))
        self.assertNotEqual((genre, locale), ("mystery", "en"))

    def test_favors_best_performing_pair_after_exploration(self):
        videos = []
        for genre in ("mystery", "horror", "friendship", "betrayal"):
            for locale in ("en", "tr"):
                rate = 600 if (genre, locale) == ("horror", "tr") else 80
                videos.extend([
                    self.make_video(genre, locale, 1, rate),
                    self.make_video(genre, locale, 2, rate),
                ])
        state = {"recentVideos": videos}
        with patch("tools.shorts_pipeline.random.random", return_value=0.9):
            self.assertEqual(choose_format(state, self.now), ("horror", "tr"))

    def test_adaptive_interval_grows_when_views_per_day_improve(self):
        videos = [
            self.make_video("horror", "tr", 1, 600),
            self.make_video("horror", "tr", 2, 600),
            self.make_video("horror", "tr", 3, 600),
            self.make_video("mystery", "en", 4, 100),
            self.make_video("mystery", "en", 5, 100),
            self.make_video("mystery", "en", 6, 100),
        ]
        self.assertEqual(cadence_hours({"recentVideos": videos}, self.now), 22)

    def test_adaptive_interval_slows_when_views_per_day_fall(self):
        videos = [
            self.make_video("horror", "tr", 1, 40),
            self.make_video("horror", "tr", 2, 40),
            self.make_video("horror", "tr", 3, 40),
            self.make_video("mystery", "en", 4, 300),
            self.make_video("mystery", "en", 5, 300),
            self.make_video("mystery", "en", 6, 300),
        ]
        self.assertEqual(cadence_hours({"recentVideos": videos}, self.now), 70)

    def test_uses_exploration_interval_with_insufficient_data(self):
        state = {"recentVideos": [self.make_video("mystery", "en", 1, 50)]}
        self.assertEqual(cadence_hours(state, self.now), 48)

    def test_weekly_safety_cap_is_enforced(self):
        videos = [
            self.make_video("mystery", "en", age, 100)
            for age in (0.2, 0.5, 1, 2, 3)
        ]
        allowed, message = cadence_allows_publish({"recentVideos": videos}, self.now)
        self.assertFalse(allowed)
        self.assertIn("safety cap", message)

    def test_manual_force_bypasses_wait_but_not_weekly_cap(self):
        last = (self.now - timedelta(hours=1)).isoformat()
        allowed, _ = cadence_allows_publish({"lastPublishedAt": last, "recentVideos": []}, self.now, force=True)
        self.assertTrue(allowed)
        videos = [self.make_video("mystery", "en", age, 100) for age in (0.2, 0.5, 1, 2, 3)]
        allowed, _ = cadence_allows_publish({"recentVideos": videos}, self.now, force=True)
        self.assertFalse(allowed)

    def test_scheduled_publish_time_is_future_at_istanbul_evening(self):
        run_time = datetime(2026, 12, 19, 16, 50, tzinfo=timezone.utc)
        scheduled = scheduled_publish_time(run_time)
        local = scheduled.astimezone(__import__("zoneinfo").ZoneInfo("Europe/Istanbul"))
        self.assertEqual((local.hour, local.minute), (20, 15))
        self.assertGreater(scheduled, run_time)

    def test_metric_merge_updates_existing_video_without_duplicates(self):
        existing = [{"id": "video-1", "views": 10, "genre": "mystery", "locale": "en"}]
        latest = [{"id": "video-1", "views": 99, "likes": 3}]
        merged = merge_metrics(existing, latest)
        self.assertEqual(len(merged), 1)
        self.assertEqual(merged[0]["views"], 99)
        self.assertEqual(merged[0]["genre"], "mystery")

    def test_video_rate_handles_missing_or_invalid_dates(self):
        self.assertEqual(video_rate({"publishedAt": "invalid", "views": 100}, self.now), 0.0)


    def test_parses_json_wrapped_in_markdown_fence(self):
        fence = chr(96) * 3
        payload = parse_model_json(
            fence + "json\n{\"title\":\"A new story\",\"scenes\":[]}\n" + fence
        )
        self.assertEqual(payload["title"], "A new story")

    def test_applies_valid_generated_script_and_keeps_render_metadata(self):
        project = {
            "title": "Template title",
            "genre": "horror",
            "locale": "tr",
            "scenes": [
                {"duration": 9, "setting": "dark corridor", "mood": "horror"},
                {"duration": 9, "setting": "neon city", "mood": "horror"},
            ],
        }
        payload = {
            "title": "Yeni bir hikâye",
            "scenes": [
                {"title": "Gizemli kapı", "narration": "Koridorun sonunda dün orada olmayan bir kapı belirdi.", "caption": "O KAPI DÜN YOKTU", "setting": "forest"},
                {"title": "Son mesaj", "narration": "Kapının ardındaki ses onun kendi sesiyle yardım istedi.", "caption": "KİM KONUŞUYOR?", "setting": "invalid-place"},
            ],
        }
        result = apply_generated_story(project, payload)
        self.assertEqual(result["title"], "Yeni bir hikâye")
        self.assertEqual(result["scriptEngine"], "Qwen3-1.7B Q8_0")
        self.assertEqual(result["scenes"][0]["setting"], "forest")
        self.assertEqual(result["scenes"][1]["setting"], "neon city")
        self.assertEqual(result["scenes"][0]["duration"], 9)
        self.assertEqual(result["scenes"][0]["mood"], "horror")
        self.assertEqual(result["scenes"][0]["lead"], result["scenes"][1]["lead"])
        self.assertNotEqual(result["scenes"][0]["lead"], result["scenes"][0]["partner"])

    def test_rejects_model_output_with_wrong_scene_count(self):
        with self.assertRaises(ValueError):
            apply_generated_story(
                {"genre": "mystery", "scenes": [{"duration": 8}]},
                {"title": "Incomplete", "scenes": []},
            )

    def test_rejects_model_output_with_missing_required_text(self):
        with self.assertRaises(ValueError):
            apply_generated_story(
                {"genre": "mystery", "scenes": [{"duration": 8}]},
                {"title": "Incomplete", "scenes": [{"title": "", "narration": "Text", "caption": "Caption"}]},
            )


    def test_piper_python_api_creates_one_wav_per_scene_with_one_model_load(self):
        class FakeVoice:
            load_calls = 0

            @classmethod
            def load(cls, model_path):
                cls.load_calls += 1
                return cls()

            def synthesize_wav(self, text, wav_file):
                wav_file.setnchannels(1)
                wav_file.setsampwidth(2)
                wav_file.setframerate(22050)
                wav_file.writeframes(b"\x00\x00" * 100)

        fake_module = types.ModuleType("piper_tts")
        fake_module.PiperVoice = FakeVoice
        with tempfile.TemporaryDirectory() as folder:
            with patch.dict(sys.modules, {"piper_tts": fake_module}):
                outputs = synthesize_piper_lines(
                    ["An English line.", "Bir Türkçe cümle."],
                    Path("fake-voice.onnx"),
                    Path(folder),
                )
            self.assertEqual(len(outputs), 2)
            self.assertEqual(FakeVoice.load_calls, 1)
            with wave.open(str(outputs[0]), "rb") as wav_file:
                self.assertEqual(wav_file.getnchannels(), 1)
                self.assertEqual(wav_file.getframerate(), 22050)
                self.assertEqual(wav_file.getnframes(), 100)

    def test_youtube_title_is_sanitized_and_has_fallback(self):
        self.assertEqual(sanitize_youtube_title("Bad <Title>\r\nNext"), "Bad TitleNext")
        self.assertEqual(sanitize_youtube_title("   "), "ShortsForge story")
        self.assertLessEqual(len(sanitize_youtube_title("x" * 150)), 95)



if __name__ == "__main__":
    unittest.main()
