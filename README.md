# ShortsForge v0.8.0

ShortsForge is a mobile-first story studio with an optional cloud production workflow. The original browser editor, 3D scene engine, local video library, Blender export, and Kaggle handoff remain in place. The cloud workflow generates original bilingual scripts with a small local Qwen language model, renders vertical 9:16 scenes, adds a neural synthetic Piper voice, and can schedule the resulting MP4 on the connected YouTube channel.

## Included

- Responsive dark dashboard with Create, My Videos, and Settings views.
- English and Turkish story templates for mystery, horror, friendship, and betrayal.
- Editable 30, 45, and 60-second story scenes, narration, captions, and review-first or local auto-render modes.
- Three.js WebGL scenes with CC0 block-style characters, themed environments, actions, camera moves, and captions embedded in the render.
- Browser-only preview, optional user-provided narration, IndexedDB video library, and WebM/MP4 export.
- Optional Blender cinematic render and manual Kaggle notebook export.
- Cloud production workflow in .github/workflows/auto-shorts.yml. It uses a standard GitHub-hosted runner, Qwen3-1.7B (Q8_0), Blender, FFmpeg, and Piper neural TTS. The Qwen model drafts the English or Turkish script on the runner CPU; Piper creates the matching voice track and Blender renders the scenes.
- Optional YouTube OAuth connection using GitHub Actions secrets. Videos are uploaded as private with a future publishAt value for 20:15 Europe/Istanbul, as required by YouTube's scheduling API; YouTube handles public release at the scheduled time.
- Basic performance adaptation from view counts per day. It explores under-tested genre/language pairs, learns which pairs perform better, changes the minimum gap between uploads, and enforces a maximum of five Shorts per rolling seven-day period.
- A review-only workflow that renders a video artifact without publishing it. The manual workflow's default is dry-run, so the first click cannot upload a video by accident.

## Cloud setup from a phone

The cloud runner starts from GitHub Actions, so no computer or Replit Agent is required. Merge the cloud workflow to the repository's default branch before relying on its daily schedule. Scheduled GitHub Actions run only from the default branch.

1. Open the repository's Settings → Secrets and variables → Actions page.
2. Add these repository secrets: YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, and YOUTUBE_REFRESH_TOKEN. Do not put these values in source files, issue comments, or the ShortsForge browser interface.
3. In Google Cloud, create a project, enable YouTube Data API v3, and configure OAuth for the Google account that owns the channel. Use the scopes https://www.googleapis.com/auth/youtube.upload and https://www.googleapis.com/auth/youtube.readonly. Request offline access so Google issues a refresh token.
4. Use Google's OAuth Playground with your own OAuth client credentials and the redirect URI https://developers.google.com/oauthplayground to authorize the channel and obtain the refresh token. Store it only as the YOUTUBE_REFRESH_TOKEN repository secret.
5. Open Actions → ShortsForge cloud production → Run workflow. Keep dry_run checked for the first run. Download the generated MP4 from the workflow artifact and review it. The review_only option also creates an approval artifact without uploading.
6. After a successful dry run and channel connection, run the workflow with dry_run unchecked to schedule a video. The daily schedule is 17:00 UTC (20:00 Türkiye time).

Google OAuth projects in external Testing mode issue refresh tokens that expire after seven days for YouTube scopes. Google also offers a Personal audience type for a one-person app: it can authorize only the project creator's Google account and cannot later be changed to External or Internal. Use it only if you are connecting your own channel and the Personal option is offered. Otherwise, use External in Production and complete any verification required for the requested scopes. If Google expires or revokes the refresh token, replace the GitHub secret. The runner reports the connection error and does not expose the token.

As of 2 November 2026, YouTube reversed the older rule that restricted uploads from unverified API projects to private viewing. This workflow still uploads with privacyStatus=private because YouTube requires private status when setting publishAt; YouTube then handles the scheduled publication. The channel, account, content, API quota, OAuth consent and current YouTube policies can still affect publishing.

## Cost and operating limits

- The cloud workflow is designed around public-repository GitHub Actions standard runners, which GitHub currently lists as free. It still has runner timeouts, queue delays, and service policies; it is not unlimited 24/7 compute. The Qwen3 Q8_0 model adds about 1.83 GB and its SHA-256 is checked after download to the initial download and runs on CPU; model caching reduces repeated downloads.
- Qwen3-1.7B is an Apache-2.0 open-weight language model. Piper, Blender, FFmpeg, and llama.cpp runtime are open-source tools. The Qwen and voice model files are downloaded into the temporary runner cache and are not committed to this repository.
- YouTube API access is subject to Google's quota, OAuth consent, account and current policy requirements. No paid AI API is called.
- Story scripts are drafted by a small local Qwen model on the temporary runner, with structural validation and a built-in template bypass for troubleshooting. Piper supplies neural synthetic narration. The visuals are procedural Three.js/Blender 3D scenes rather than diffusion-generated images; this version does not call a hosted AI API. Small local models can still make weak or inaccurate creative choices, so review the first outputs.
- automation/metrics.json stores limited aggregate learning data (hashed video identifiers, upload dates, language/genre and view counts) in the public repository. It contains no OAuth credentials, access tokens, refresh tokens, private video URLs, or video titles.
- Scheduled GitHub Actions run on the repository's default branch. GitHub may disable scheduled workflows in public repositories after 60 days without repository activity; check the Actions tab periodically.

## Run locally

Requires Python 3.9+ and a modern browser.

~~~bash
python3 server.py
~~~

Open http://localhost:8000. On Windows, python server.py is also supported. Run npm test (Node.js and Python are required).

The cloud pipeline can also be dry-run locally on a Linux machine with Blender, FFmpeg, Node.js, Python, piper-tts, and llama-cpp-python installed:

~~~bash
python -m pip install piper-tts
python -m pip install llama-cpp-python --extra-index-url https://abetlen.github.io/llama-cpp-python/whl/cpu
python tools/shorts_pipeline.py --dry-run
~~~

The local dry-run downloads the selected Piper voice model to .cache/piper/, renders a video to dist/, and never connects to YouTube. Do not run a live upload from a shared or untrusted computer.

## Project structure

- index.html — application interface
- styles.css — responsive dark theme
- app.js — editor interactions, preview, local video rendering and browser storage
- story-engine.js and story-locales.js — bilingual built-in story templates
- scene-engine.js — Three.js WebGL scenes, characters, actions and captions
- audio-engine.js — browser render audio
- server.py — local server and loopback-only FFmpeg endpoint
- tools/generate-short.js — CLI story/project generation for the cloud runner
- tools/shorts_pipeline.py — neural TTS, Blender rendering, adaptive scheduling and YouTube upload
- .github/workflows/auto-shorts.yml — daily and manual cloud workflow
- automation/metrics.json — non-secret adaptive performance state
- KURULUM-TR.md — Turkish setup guide
- tests/ — JavaScript and Python tests
