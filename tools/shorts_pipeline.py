#!/usr/bin/env python3
"""Free-tier ShortsForge production and YouTube publishing runner.

This runner is intended for GitHub Actions on a public repository. Secrets are
read only from environment variables and are never written into the repository.
"""
from __future__ import annotations

import argparse
import json
import hashlib
import os
import random
import re
import shutil
import statistics
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
import wave
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
STATE_PATH = ROOT / "automation" / "metrics.json"
GENERATOR_PATH = ROOT / "tools" / "generate-short.js"
BLENDER_TEMPLATE = ROOT / "tools" / "blender_render.py"
DIST_DIR = ROOT / "dist"
GENRES = ("mystery", "horror", "friendship", "betrayal")
LOCALES = ("en", "tr")
ISTANBUL = ZoneInfo("Europe/Istanbul")
MAX_WEEKLY_UPLOADS = 5
YOUTUBE_API = "https://www.googleapis.com/youtube/v3"
TOKEN_URL = "https://oauth2.googleapis.com/token"
SCRIPT_MODEL_PATH = ROOT / ".cache" / "llm" / "qwen3-1.7b-q8_0.gguf"
SCRIPT_MODEL_URL = "https://huggingface.co/Qwen/Qwen3-1.7B-GGUF/resolve/90862c4b9d2787eaed51d12237eafdfe7c5f6077/Qwen3-1.7B-Q8_0.gguf"
SCRIPT_MODEL_MIN_BYTES = 1_500_000_000
SCRIPT_MODEL_SHA256 = "061b54daade076b5d3362dac252678d17da8c68f07560be70818cace6590cb1a"
SCRIPT_MODEL_NAME = "Qwen3-1.7B Q8_0"

VOICE_MODELS = {
    "en": {
        "model": "en_US-lessac-medium.onnx",
        "sha256": "5efe09e69902187827af646e1a6e9d269dee769f9877d17b16b1b46eeaaf019f",
        "config": "en_US-lessac-medium.onnx.json",
        "base": "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/"
    },
    "tr": {
        "model": "ilkiz.onnx",
        "sha256": "c8dbe6ea87210f2a4132efd53aaf6d548f187c756ca656dd7a20e8b251dd14c7",
        "config": "ilkiz.onnx.json",
        "base": "https://huggingface.co/ilkeraktuna/piper-tts-tr-ilkiz-medium/resolve/main/"
    }
}


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def parse_datetime(value: str | None) -> datetime | None:
    if not value or not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc)
    except ValueError:
        return None


def load_state() -> dict:
    if not STATE_PATH.exists():
        return {"schemaVersion": 1, "lastPublishedAt": None, "recentVideos": []}
    try:
        data = json.loads(STATE_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        raise RuntimeError("automation/metrics.json is invalid. Restore it from the repository history.")
    if not isinstance(data, dict) or data.get("schemaVersion") != 1:
        raise RuntimeError("Unsupported automation state version.")
    if not isinstance(data.get("recentVideos", []), list):
        raise RuntimeError("automation/metrics.json has an invalid recentVideos list.")
    data.setdefault("lastPublishedAt", None)
    data.setdefault("recentVideos", [])
    return data


def save_state(state: dict) -> None:
    STATE_PATH.parent.mkdir(parents=True, exist_ok=True)
    temporary = STATE_PATH.with_suffix(".tmp")
    temporary.write_text(json.dumps(state, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporary.replace(STATE_PATH)


def video_rate(video: dict, now: datetime | None = None) -> float:
    now = now or utc_now()
    published = parse_datetime(video.get("publishedAt"))
    if not published:
        return 0.0
    age_days = max(1.0, (now - published).total_seconds() / 86400)
    try:
        views = max(0, int(video.get("views", 0)))
    except (TypeError, ValueError):
        views = 0
    return views / age_days


def choose_format(state: dict, now: datetime | None = None) -> tuple[str, str]:
    """Explore under-tested genre/language pairs, then favor measured winners."""
    videos = state.get("recentVideos", [])
    pairs = [(genre, locale) for genre in GENRES for locale in LOCALES]
    counts = {
        f"{genre}:{locale}": sum(
            1 for item in videos
            if item.get("genre") == genre and item.get("locale") == locale
        )
        for genre, locale in pairs
    }
    least_seen = min(counts.values(), default=0)
    candidates = [pair for pair in pairs if counts[f"{pair[0]}:{pair[1]}"] == least_seen]
    if least_seen < 2:
        return random.choice(candidates)

    now = now or utc_now()
    scores: dict[tuple[str, str], float] = {}
    for pair in pairs:
        group = [
            video_rate(item, now) for item in videos
            if item.get("genre") == pair[0] and item.get("locale") == pair[1]
        ]
        scores[pair] = statistics.median(group[-5:]) if group else 0.0

    # Keep a small exploration chance so a single early hit does not lock the channel.
    if random.random() < 0.15:
        return random.choice(pairs)
    return max(pairs, key=lambda pair: scores[pair])


def cadence_hours(state: dict, now: datetime | None = None) -> int:
    """Adjust the minimum interval using the latest results; never exceed five/week."""
    now = now or utc_now()
    videos = sorted(
        [item for item in state.get("recentVideos", []) if parse_datetime(item.get("publishedAt"))],
        key=lambda item: parse_datetime(item["publishedAt"]),
        reverse=True
    )
    if len(videos) < 4:
        return 48
    newer = [video_rate(item, now) for item in videos[:3]]
    older = [video_rate(item, now) for item in videos[3:6]]
    new_median = statistics.median(newer) if newer else 0.0
    old_median = statistics.median(older) if older else 0.0
    if old_median <= 0:
        return 36
    ratio = new_median / old_median
    if ratio >= 1.2:
        return 22
    if ratio <= 0.65:
        return 70
    return 46


def cadence_allows_publish(state: dict, now: datetime | None = None, force: bool = False) -> tuple[bool, str]:
    now = now or utc_now()
    videos = state.get("recentVideos", [])
    week_ago = now - timedelta(days=7)
    weekly = sum(
        1 for item in videos
        if (published := parse_datetime(item.get("publishedAt"))) and published >= week_ago
    )
    if weekly >= MAX_WEEKLY_UPLOADS:
        return False, f"Weekly safety cap reached ({MAX_WEEKLY_UPLOADS} Shorts in 7 days)."
    if force:
        return True, "Manual force run."
    last_published = parse_datetime(state.get("lastPublishedAt"))
    if not last_published and videos:
        last_published = max(
            (parse_datetime(item.get("publishedAt")) for item in videos if parse_datetime(item.get("publishedAt"))),
            default=None
        )
    if last_published:
        elapsed = (now - last_published).total_seconds() / 3600
        required = cadence_hours(state, now)
        if elapsed < required:
            return False, f"Adaptive schedule: next upload window in about {max(1, round(required - elapsed))} hours."
    return True, "Publishing window is open."


def load_json_url(url: str, headers: dict | None = None, data: bytes | None = None) -> dict:
    request = urllib.request.Request(url, data=data, headers=headers or {}, method="POST" if data is not None else "GET")
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        body = error.read(4096).decode("utf-8", errors="replace")
        try:
            detail = json.loads(body).get("error", {}).get("message", body)
        except json.JSONDecodeError:
            detail = body
        raise RuntimeError(f"YouTube API request failed ({error.code}): {detail}") from error
    except urllib.error.URLError as error:
        raise RuntimeError(f"Could not reach Google APIs: {error.reason}") from error


def sanitize_youtube_title(value: str) -> str:
    title = re.sub(r"[<>\r\n]", "", str(value or "")).strip()[:95]
    return title or "ShortsForge story"


class YouTubeClient:
    def __init__(self, client_id: str, client_secret: str, refresh_token: str):
        if not all((client_id, client_secret, refresh_token)):
            raise RuntimeError("YouTube is not connected. Add YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, and YOUTUBE_REFRESH_TOKEN as GitHub Actions secrets.")
        form = urllib.parse.urlencode({
            "client_id": client_id,
            "client_secret": client_secret,
            "refresh_token": refresh_token,
            "grant_type": "refresh_token"
        }).encode("utf-8")
        token = load_json_url(TOKEN_URL, {"Content-Type": "application/x-www-form-urlencoded"}, form)
        access_token = token.get("access_token")
        if not access_token:
            raise RuntimeError("Google did not return an access token. Reconnect YouTube and replace the refresh-token secret.")
        self.headers = {"Authorization": f"Bearer {access_token}", "Accept": "application/json"}

    def get(self, method: str, params: dict) -> dict:
        query = urllib.parse.urlencode(params)
        return load_json_url(f"{YOUTUBE_API}/{method}?{query}", self.headers)

    def recent_shortsforge_videos(self) -> list[dict]:
        channels = self.get("channels", {"part": "contentDetails", "mine": "true", "maxResults": 1})
        items = channels.get("items", [])
        if not items:
            raise RuntimeError("No YouTube channel was returned for the connected Google account.")
        uploads_playlist = items[0].get("contentDetails", {}).get("relatedPlaylists", {}).get("uploads")
        if not uploads_playlist:
            raise RuntimeError("Could not find the channel uploads playlist.")
        playlist = self.get("playlistItems", {"part": "snippet", "playlistId": uploads_playlist, "maxResults": 50})
        ids = [
            item.get("snippet", {}).get("resourceId", {}).get("videoId")
            for item in playlist.get("items", [])
        ]
        ids = [video_id for video_id in ids if video_id]
        if not ids:
            return []
        details = self.get("videos", {"part": "snippet,statistics", "id": ",".join(ids[:50]), "maxResults": 50})
        result = []
        for item in details.get("items", []):
            snippet = item.get("snippet", {})
            description = snippet.get("description", "")
            if "#ShortsForgeAuto" not in description:
                continue
            genre_match = re.search(r"#sfgenre_(mystery|horror|friendship|betrayal)", description)
            locale_match = re.search(r"#sflang_(tr|en)", description)
            stats = item.get("statistics", {})
            result.append({
                "id": hashlib.sha256(str(item.get("id", "")).encode("utf-8")).hexdigest()[:16],
                "publishedAt": snippet.get("publishedAt"),
                "genre": genre_match.group(1) if genre_match else "mystery",
                "locale": locale_match.group(1) if locale_match else "en",
                "views": int(stats.get("viewCount", 0)),
                "likes": int(stats.get("likeCount", 0)),
                "comments": int(stats.get("commentCount", 0))
            })
        return result

    def upload(self, video_path: Path, project: dict, publish_at: datetime) -> dict:
        title = sanitize_youtube_title(project.get("title", ""))
        genre = project.get("genre", "mystery")
        locale = project.get("locale", "en")
        language_name = "Turkish" if locale == "tr" else "English"
        script_engine = str(project.get("scriptEngine", "Built-in story template"))
        script_note = (
            "The story script was drafted locally with an open-weight language model. "
            if script_engine.startswith("Qwen") else
            "The story was assembled from editable built-in templates. "
        )
        description = (
            f"An original {language_name.lower()} animated short created with ShortsForge.\n\n"
            + script_note
            + "Narration uses a synthetic AI voice. Characters and scenes are procedural 3D renders.\n\n"
            + f"#Shorts #ShortsForgeAuto #sfgenre_{genre} #sflang_{locale}"
        )
        metadata = {
            "snippet": {
                "title": title,
                "description": description,
                "categoryId": "24",
                "defaultLanguage": "tr" if locale == "tr" else "en"
            },
            "status": {
                "privacyStatus": "private",
                "publishAt": publish_at.isoformat().replace("+00:00", "Z")
            }
        }
        size = video_path.stat().st_size
        if size <= 0:
            raise RuntimeError("The rendered MP4 is empty.")
        start = urllib.request.Request(
            "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
            data=json.dumps(metadata).encode("utf-8"),
            headers={
                **self.headers,
                "Content-Type": "application/json; charset=UTF-8",
                "X-Upload-Content-Type": "video/mp4",
                "X-Upload-Content-Length": str(size)
            },
            method="POST"
        )
        try:
            with urllib.request.urlopen(start, timeout=60) as response:
                upload_url = response.headers.get("Location")
        except urllib.error.HTTPError as error:
            body = error.read(4096).decode("utf-8", errors="replace")
            raise RuntimeError(f"YouTube upload session could not start ({error.code}): {body}") from error
        if not upload_url:
            raise RuntimeError("YouTube did not return a resumable upload URL.")
        # The signed upload URL is kept in memory only and is never logged or persisted.
        request = urllib.request.Request(
            upload_url,
            data=video_path.read_bytes(),
            headers={"Content-Type": "video/mp4", "Content-Length": str(size)},
            method="PUT"
        )
        try:
            with urllib.request.urlopen(request, timeout=600) as response:
                return json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as error:
            body = error.read(4096).decode("utf-8", errors="replace")
            raise RuntimeError(f"YouTube video upload failed ({error.code}): {body}") from error


def merge_metrics(existing: list[dict], latest: list[dict]) -> list[dict]:
    by_id = {item.get("id"): item for item in existing if item.get("id")}
    for item in latest:
        if item.get("id"):
            old = by_id.get(item["id"], {})
            by_id[item["id"]] = {**old, **item}
    merged = sorted(
        by_id.values(),
        key=lambda item: parse_datetime(item.get("publishedAt")) or datetime.min.replace(tzinfo=timezone.utc),
        reverse=True
    )
    return merged[:100]


def scheduled_publish_time(now: datetime | None = None) -> datetime:
    local_now = (now or utc_now()).astimezone(ISTANBUL)
    candidate = local_now.replace(hour=20, minute=15, second=0, microsecond=0)
    if candidate <= local_now + timedelta(minutes=5):
        candidate += timedelta(days=1)
    return candidate.astimezone(timezone.utc)


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def download_file(
    url: str,
    destination: Path,
    minimum_bytes: int = 1_000,
    expected_sha256: str | None = None
) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    if destination.exists() and destination.stat().st_size >= minimum_bytes:
        if expected_sha256 is None or file_sha256(destination) == expected_sha256:
            return
        destination.unlink(missing_ok=True)
    temporary = destination.with_suffix(destination.suffix + ".part")
    request = urllib.request.Request(url, headers={"User-Agent": "ShortsForge/0.8"})
    try:
        with urllib.request.urlopen(request, timeout=120) as response, temporary.open("wb") as handle:
            shutil.copyfileobj(response, handle)
        if temporary.stat().st_size < minimum_bytes:
            raise RuntimeError(f"Downloaded asset was unexpectedly small: {destination.name}")
        if expected_sha256 and file_sha256(temporary) != expected_sha256:
            raise RuntimeError(f"Checksum mismatch for downloaded model: {destination.name}")
        temporary.replace(destination)
    except Exception:
        temporary.unlink(missing_ok=True)
        raise


def parse_model_json(raw_text: str) -> dict:
    """Extract one JSON object from a model response, rejecting malformed output."""
    text = str(raw_text or "").strip()
    fence = chr(96) * 3
    text = re.sub(r"^" + fence + r"(?:json)?\s*|\s*" + fence + r"$", "", text, flags=re.IGNORECASE)
    start = text.find("{")
    end = text.rfind("}")
    if start < 0 or end <= start:
        raise ValueError("The local story model did not return a JSON object.")
    payload = json.loads(text[start:end + 1])
    if not isinstance(payload, dict):
        raise ValueError("The local story model returned an invalid JSON shape.")
    return payload


def apply_generated_story(project: dict, payload: dict) -> dict:
    """Validate generated copy and retain safe render metadata from the template."""
    expected_scenes = len(project.get("scenes", []))
    scenes = payload.get("scenes")
    if not isinstance(scenes, list) or len(scenes) != expected_scenes:
        raise ValueError(f"The local story model must return exactly {expected_scenes} scenes.")
    title = re.sub(r"\s+", " ", str(payload.get("title", "")).strip())
    if not title:
        raise ValueError("The generated story is missing a title.")

    lead_names = (
        "Alex", "Mia", "Noah", "Lily", "Ethan", "Jay", "Kai", "Zoe",
        "Deniz", "Ece", "Mert", "Ada", "Can", "Elif", "Aras", "Duru"
    )
    lead = random.choice(lead_names)
    partner = random.choice([name for name in lead_names if name != lead])
    for index, generated in enumerate(scenes):
        if not isinstance(generated, dict):
            raise ValueError(f"Generated scene {index + 1} is not an object.")
        base = project["scenes"][index]
        scene_title = re.sub(r"\s+", " ", str(generated.get("title", "")).strip())
        narration = re.sub(r"\s+", " ", str(generated.get("narration", "")).strip())
        caption = re.sub(r"\s+", " ", str(generated.get("caption", "")).strip())
        if not scene_title or not narration or not caption:
            raise ValueError(f"Generated scene {index + 1} is missing required text.")
        if len(scene_title) > 60 or len(narration) > 420 or len(caption) > 55:
            raise ValueError(f"Generated scene {index + 1} exceeds a safe text length.")
        setting = str(generated.get("setting") or base.get("setting") or "neon city").strip()
        allowed_settings = {
            "school hallway", "quiet street", "mysterious room", "neon city",
            "dark corridor", "spawn plaza", "forest", "bedroom", "city", "space"
        }
        if setting not in allowed_settings:
            setting = base.get("setting", "neon city")
        base.update({
            "title": scene_title,
            "narration": narration,
            "caption": caption,
            "setting": setting,
            "lead": lead,
            "partner": partner,
            "mood": project.get("genre", "mystery")
        })
    project["title"] = title[:72]
    project["scriptEngine"] = SCRIPT_MODEL_NAME
    return project


def generate_ai_story(project: dict) -> dict:
    """Generate an original bilingual short locally with a small open-weight model."""
    if os.environ.get("SHORTSFORGE_TEMPLATE_ONLY", "false").lower() == "true":
        project["scriptEngine"] = "Built-in story template"
        return project

    download_file(SCRIPT_MODEL_URL, SCRIPT_MODEL_PATH, minimum_bytes=SCRIPT_MODEL_MIN_BYTES, expected_sha256=SCRIPT_MODEL_SHA256)
    try:
        from llama_cpp import Llama
    except ImportError as error:
        raise RuntimeError(
            "The local story model runtime is missing. Install llama-cpp-python with its CPU wheel."
        ) from error

    locale = project.get("locale", "en")
    language = "Turkish" if locale == "tr" else "English"
    genre = project.get("genre", "mystery")
    duration = int(sum(float(scene.get("duration", 5)) for scene in project.get("scenes", [])))
    scene_count = len(project.get("scenes", []))
    seed_cast = ", ".join({
        str(scene.get("lead", "Alex")) for scene in project.get("scenes", [])
    })
    system = (
        "You are a short-form animation writer. Write an original, coherent fictional story. "
        "Do not use existing copyrighted characters, brands, franchise settings, real people, "
        "or real-world accusations. Keep it suitable for a general audience. Return only valid JSON."
    )
    user = (
        f"Create a fresh {genre} story for a vertical animated YouTube Short. "
        f"Write all story text in {language}. Total target runtime is {duration} seconds. "
        f"Return exactly {scene_count} scenes. Start with a strong visual hook, escalate clearly, "
        "and end with a satisfying twist, reveal, or emotional payoff. Use one consistent lead "
        "character and optionally one supporting character. Keep each narration natural to speak "
        "in about 6 to 10 seconds, usually 12 to 20 words. Captions should be short, readable "
        "screen text of 2 to 6 words. Avoid filler, repeated phrases, fake facts, calls to spam, "
        "and engagement bait. Use simple settings from: school hallway, quiet street, mysterious "
        "room, neon city, dark corridor, spawn plaza, forest, bedroom, city, space. "
        f"The starter cast was {seed_cast}; you may invent new original names. "
        "Return this JSON shape only, with no reasoning or markdown: "
        '{"title":"short video title","scenes":[{"title":"scene title","narration":"spoken narration","caption":"short on-screen caption","setting":"one allowed setting"}]} /no_think'
    )
    model = Llama(
        model_path=str(SCRIPT_MODEL_PATH),
        n_ctx=4096,
        n_threads=max(2, min(4, os.cpu_count() or 2)),
        n_batch=128,
        verbose=False
    )
    last_error = None
    for attempt in range(2):
        messages = [
            {"role": "system", "content": system},
            {"role": "user", "content": user if attempt == 0 else (
                user + " Your previous output was invalid. Return exactly the required JSON object, "
                "with every scene field filled and no text outside JSON. /no_think"
            )}
        ]
        response = model.create_chat_completion(
            messages=messages,
            temperature=0.82 if attempt == 0 else 0.55,
            top_p=0.9,
            repeat_penalty=1.12,
            max_tokens=1500,
            response_format={"type": "json_object"}
        )
        raw = response.get("choices", [{}])[0].get("message", {}).get("content", "")
        try:
            generated = parse_model_json(raw)
            return apply_generated_story(project, generated)
        except (ValueError, json.JSONDecodeError) as error:
            last_error = error
    raise RuntimeError(f"The local story model failed validation after two attempts: {last_error}")


def synthesize_piper_lines(lines: list[str], model_path: Path, output_dir: Path) -> list[Path]:
    """Load Piper once and write one speech WAV per scene using its Python API."""
    try:
        from piper_tts import PiperVoice
    except ImportError as error:
        raise RuntimeError("The Piper neural voice runtime is missing. Install piper-tts.") from error
    output_dir.mkdir(parents=True, exist_ok=True)
    voice = PiperVoice.load(str(model_path))
    outputs = []
    for index, line in enumerate(lines, start=1):
        output = output_dir / f"{index:04d}.wav"
        with wave.open(str(output), "wb") as wav_file:
            voice.synthesize_wav(line, wav_file)
        if not output.exists() or output.stat().st_size <= 44:
            raise RuntimeError(f"Piper did not produce a valid voice file for scene {index}.")
        outputs.append(output)
    return outputs


def generate_voice_audio(project: dict, work_dir: Path) -> Path:
    locale = project.get("locale", "en")
    voice = VOICE_MODELS.get(locale)
    if not voice:
        raise RuntimeError(f"No neural TTS voice is configured for locale: {locale}")
    model_dir = ROOT / ".cache" / "piper"
    model_path = model_dir / voice["model"]
    config_path = model_dir / voice["config"]
    download_file(voice["base"] + voice["model"], model_path, minimum_bytes=50_000_000, expected_sha256=voice["sha256"])
    download_file(voice["base"] + voice["config"], config_path)
    raw_dir = work_dir / "voice-raw"
    raw_dir.mkdir(parents=True, exist_ok=True)
    lines = [re.sub(r"\s+", " ", str(scene.get("narration", "")).strip()) for scene in project["scenes"]]
    if any(not line for line in lines):
        raise RuntimeError("Each scene needs narration before voice generation.")
    raw_files = synthesize_piper_lines(lines, model_path, raw_dir)
    if len(raw_files) != len(project["scenes"]):
        raise RuntimeError(f"Piper returned {len(raw_files)} voice clips for {len(project['scenes'])} scenes.")
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("FFmpeg is required to align narration with the video.")
    padded_files = []
    for index, (scene, raw_file) in enumerate(zip(project["scenes"], raw_files), start=1):
        duration = max(1.0, float(scene.get("duration", 5)))
        output = work_dir / f"voice-padded-{index:02d}.wav"
        subprocess.run([
            ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-i", str(raw_file),
            "-af", f"apad,atrim=duration={duration:.3f}",
            "-ar", "44100", "-ac", "2", "-c:a", "pcm_s16le", str(output)
        ], check=True, timeout=180)
        padded_files.append(output)
    concat_file = work_dir / "voice-list.txt"
    concat_file.write_text(
        "".join(f"file '{path.as_posix()}'\n" for path in padded_files),
        encoding="utf-8"
    )
    narration = work_dir / "narration.wav"
    subprocess.run([
        ffmpeg, "-hide_banner", "-loglevel", "error", "-y",
        "-f", "concat", "-safe", "0", "-i", str(concat_file),
        "-c:a", "pcm_s16le", str(narration)
    ], check=True, timeout=180)
    return narration


def generate_and_render(genre: str, locale: str, length: int) -> tuple[Path, dict]:
    if shutil.which("blender") is None:
        raise RuntimeError("Blender is missing. Install Blender in the cloud runner before rendering.")
    if shutil.which("ffmpeg") is None:
        raise RuntimeError("FFmpeg is missing. Install FFmpeg in the cloud runner before rendering.")
    DIST_DIR.mkdir(parents=True, exist_ok=True)
    for old in DIST_DIR.glob("shortsforge-*"):
        if old.is_file():
            old.unlink()
        elif old.is_dir():
            shutil.rmtree(old)
    project_json = DIST_DIR / "project.json"
    subprocess.run([
        "node", str(GENERATOR_PATH), "--genre", genre, "--locale", locale,
        "--length", str(length), "--output", str(project_json)
    ], check=True, cwd=ROOT, timeout=60)
    project = json.loads(project_json.read_text(encoding="utf-8"))
    project = generate_ai_story(project)
    template = BLENDER_TEMPLATE.read_text(encoding="utf-8")
    placeholder = "PROJECT_DATA = None  # PROJECT_DATA_PLACEHOLDER"
    if placeholder not in template:
        raise RuntimeError("The Blender render template no longer has its project data placeholder.")
    encoded_project = json.dumps(json.dumps(project, ensure_ascii=False))
    script = template.replace(placeholder, f"PROJECT_DATA = json.loads({encoded_project})")
    blender_script = DIST_DIR / "shortsforge_render.py"
    blender_script.write_text(script, encoding="utf-8")
    subprocess.run(["blender", "-b", "--python", str(blender_script)], check=True, cwd=DIST_DIR, timeout=2400)
    silent_video = DIST_DIR / "shortsforge-render.mp4"
    if not silent_video.exists() or silent_video.stat().st_size < 10_000:
        raise RuntimeError("Blender did not create a valid MP4 render.")
    with tempfile.TemporaryDirectory(prefix="shortsforge-audio-") as temp:
        audio_dir = Path(temp)
        narration = generate_voice_audio(project, audio_dir)
        final_video = DIST_DIR / "shortsforge-short.mp4"
        subprocess.run([
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
            "-i", str(silent_video), "-i", str(narration),
            "-map", "0:v:0", "-map", "1:a:0",
            "-c:v", "copy", "-c:a", "aac", "-b:a", "128k",
            "-shortest", "-movflags", "+faststart", str(final_video)
        ], check=True, timeout=300)
    silent_video.unlink(missing_ok=True)
    project["generatedAt"] = utc_now().isoformat()
    (DIST_DIR / "project.json").write_text(json.dumps(project, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return DIST_DIR / "shortsforge-short.mp4", project


def connect_youtube_and_refresh(state: dict, force: bool = False) -> YouTubeClient | None:
    client_id = os.environ.get("YOUTUBE_CLIENT_ID", "")
    client_secret = os.environ.get("YOUTUBE_CLIENT_SECRET", "")
    refresh_token = os.environ.get("YOUTUBE_REFRESH_TOKEN", "")
    if not all((client_id, client_secret, refresh_token)):
        print("YouTube secrets are not configured; no upload will be attempted.", file=sys.stderr)
        return None
    client = YouTubeClient(client_id, client_secret, refresh_token)
    latest = client.recent_shortsforge_videos()
    state["recentVideos"] = merge_metrics(state.get("recentVideos", []), latest)
    allowed, message = cadence_allows_publish(state, force=force)
    print(message)
    return client if allowed else None


def record_scheduled_upload(client: YouTubeClient, video_path: Path, project: dict, state: dict) -> None:
    genre = project.get("genre")
    locale = project.get("locale")
    if genre not in GENRES or locale not in LOCALES:
        raise RuntimeError("The approved project has an unsupported genre or language.")
    publish_at = scheduled_publish_time()
    uploaded = client.upload(video_path, project, publish_at)
    video_id = uploaded.get("id")
    if not video_id:
        raise RuntimeError("YouTube did not return a video ID after upload.")
    record = {
        "id": hashlib.sha256(str(video_id).encode("utf-8")).hexdigest()[:16],
        "publishedAt": publish_at.isoformat(),
        "genre": genre,
        "locale": locale,
        "views": 0,
        "likes": 0,
        "comments": 0
    }
    state["recentVideos"] = merge_metrics(state.get("recentVideos", []), [record])
    state["lastPublishedAt"] = publish_at.isoformat()
    state["lastSelected"] = {"genre": genre, "locale": locale}
    state["lastRunAt"] = utc_now().isoformat()
    save_state(state)
    print(f"Short scheduled for {publish_at.astimezone(ISTANBUL).isoformat()}.")


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate, narrate, render, review, and schedule a ShortsForge Short.")
    parser.add_argument("--dry-run", action="store_true", help="Render a preview without connecting to YouTube.")
    parser.add_argument("--review-only", action="store_true", help="Render an approval-ready video but do not upload it.")
    parser.add_argument("--force", action="store_true", help="Ignore the adaptive interval; the weekly safety cap still applies.")
    parser.add_argument("--genre", choices=GENRES, help="Optional format override for a manual run.")
    parser.add_argument("--locale", choices=LOCALES, help="Optional language override for a manual run.")
    parser.add_argument(
        "--publish-existing", nargs=2, metavar=("VIDEO_MP4", "PROJECT_JSON"),
        help="Upload an already-reviewed MP4 and its matching project JSON without re-rendering."
    )
    args = parser.parse_args()

    state = load_state()
    force = args.force or os.environ.get("SHORTSFORGE_FORCE", "false").lower() == "true"
    review_required = os.environ.get("SHORTSFORGE_REVIEW_REQUIRED", "false").lower() == "true"
    review_only = args.review_only or review_required

    if args.publish_existing:
        if args.dry_run or review_only:
            raise RuntimeError("--publish-existing cannot be combined with dry-run or review-only.")
        video_path, project_path = (Path(value).resolve() for value in args.publish_existing)
        if not video_path.is_file() or video_path.suffix.lower() != ".mp4":
            raise RuntimeError("The reviewed MP4 artifact is missing or invalid.")
        if not project_path.is_file():
            raise RuntimeError("The matching project JSON artifact is missing.")
        project = json.loads(project_path.read_text(encoding="utf-8"))
        if project.get("format") != "shortsforge-blender-project" or not project.get("scenes"):
            raise RuntimeError("The reviewed project JSON is invalid.")
        allowed_client = connect_youtube_and_refresh(state, force=force)
        if allowed_client is None:
            state["lastRunAt"] = utc_now().isoformat()
            save_state(state)
            print("Approved video was not uploaded because YouTube is not connected or the adaptive schedule is closed.")
            return 0
        record_scheduled_upload(allowed_client, video_path, project, state)
        return 0

    if not args.dry_run and not review_only:
        client = connect_youtube_and_refresh(state, force=force)
        if client is None:
            state["lastRunAt"] = utc_now().isoformat()
            save_state(state)
            return 0
    else:
        client = None

    chosen_genre, chosen_locale = choose_format(state)
    genre = args.genre or chosen_genre
    locale = args.locale or chosen_locale
    length = 45
    if not args.dry_run and client is not None:
        recent_rates = [video_rate(item) for item in state.get("recentVideos", [])[:5]]
        if len(recent_rates) >= 3 and statistics.median(recent_rates) > 250:
            length = 60

    print(f"Preparing {locale.upper()} {genre} Short ({length}s).")
    video_path, project = generate_and_render(genre, locale, length)
    print(f"Rendered video: {video_path}")
    if args.dry_run or review_only or client is None:
        print("Preview ready. No YouTube upload was attempted.")
        state["lastRunAt"] = utc_now().isoformat()
        save_state(state)
        return 0

    record_scheduled_upload(client, video_path, project, state)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (RuntimeError, OSError, subprocess.CalledProcessError, json.JSONDecodeError) as error:
        print(f"ShortsForge pipeline error: {error}", file=sys.stderr)
        raise SystemExit(1)
