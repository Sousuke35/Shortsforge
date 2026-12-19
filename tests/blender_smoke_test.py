#!/usr/bin/env python3
"""Run a real, tiny Blender-to-H.264 smoke render for the ShortsForge template."""
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TEMPLATE = ROOT / "tools" / "blender_render.py"


def main():
    blender = shutil.which("blender")
    ffprobe = shutil.which("ffprobe")
    if not blender or not ffprobe:
        raise SystemExit("Blender and FFmpeg/ffprobe must be installed for this smoke test.")

    project = {
        "format": "shortsforge-blender-project",
        "version": 1,
        "title": "CI render smoke test",
        "scenes": [{
            "title": "A tiny test story",
            "caption": "ShortsForge render check",
            "duration": 1,
            "lead": "Hero",
            "partner": "Friend",
            "mood": "mystery",
        }],
    }
    template = TEMPLATE.read_text(encoding="utf-8")
    marker = "PROJECT_DATA = None  # PROJECT_DATA_PLACEHOLDER"
    if template.count(marker) != 1:
        raise SystemExit("Blender template must contain exactly one project-data marker.")
    injected = "PROJECT_DATA = json.loads(" + json.dumps(json.dumps(project)) + ")"

    with tempfile.TemporaryDirectory(prefix="shortsforge-blender-") as temp:
        work = Path(temp)
        render_script = work / "shortsforge_render.py"
        render_script.write_text(template.replace(marker, injected), encoding="utf-8")
        env = os.environ.copy()
        env["SHORTSFORGE_SMOKE_TEST"] = "1"
        env["EGL_PLATFORM"] = "surfaceless"
        env["LIBGL_ALWAYS_SOFTWARE"] = "1"
        run = subprocess.run(
            [blender, "-b", "--python", str(render_script)],
            cwd=work,
            env=env,
            text=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            timeout=600,
        )
        print(run.stdout)
        if run.returncode:
            raise SystemExit(f"Blender render failed with exit code {run.returncode}.")

        video = work / "shortsforge-render.mp4"
        if not video.is_file() or video.stat().st_size < 1024:
            raise SystemExit("Blender did not produce a non-empty MP4 file.")

        probe = subprocess.run(
            [ffprobe, "-v", "error", "-select_streams", "v:0",
             "-show_entries", "stream=codec_name,width,height",
             "-of", "json", str(video)],
            check=True,
            text=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            timeout=30,
        )
        stream = json.loads(probe.stdout)["streams"][0]
        if stream.get("codec_name") != "h264":
            raise SystemExit(f"Expected H.264 output, got {stream.get('codec_name')!r}.")
        if stream.get("width", 0) >= stream.get("height", 0):
            raise SystemExit(f"Expected vertical MP4 dimensions, got {stream.get('width')}x{stream.get('height')}.")
        print(f"Blender smoke render OK: {video.stat().st_size} bytes, "
              f"{stream['width']}x{stream['height']}, {stream['codec_name']}.")


if __name__ == "__main__":
    main()
