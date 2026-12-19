# ShortsForge v0.7.1

ShortsForge is a mobile-first, local-first browser studio for building original vertical story videos with block-style characters. It runs without an account or paid AI API. Drafts, narration files, and rendered videos stay in the browser/device unless the user chooses to download or share them.

## Included in v0.7.1

- Responsive dark dashboard with Create, My Videos, and Settings views.
- Review-first and auto-render workflows.
- Built-in story templates for mystery, horror, friendship, and betrayal, with English and Turkish story text and matching browser voice-preview language.
- 30, 45, and 60-second story setups with editable scene titles, narration, and captions.
- Real-time WebGL 3D scenes powered by Three.js and two lightweight, rigged blocky GLB characters from the CC0 Free Low-Poly Characters pack. The models include idle, walk, run, jump, fall, wave, punch, death, cheer, and dance clips.
- The two character models are downloaded once from public GitHub/CDN mirrors and cached by the browser; later scenes reuse the same assets instead of generating characters on every render.
- The character asset pack is CC0 1.0, so commercial use and modification are permitted without attribution.
- Forest, school hallway, bedroom, and city environments assembled from 3D geometry.
- Captions and progress graphics composited into the 3D render so they remain in exported videos.
- Preview playback and English voice preview using voices installed in the browser/device.
- Optional MP3/WAV/OGG narration upload, mixed with generated ambient music and scene-transition tones in the export.
- Cinematic Blender handoff: creates layered Roblox-inspired block avatars with faces, hair, clothing details and character-specific accessories; gives each scene a themed 3D environment (forest, school, bedroom, city, space or spawn plaza); animates separate shoulder, hip and head pivots; and cuts between wide, close, two-shot and dolly camera moves. It saves a reusable `.blend` project and renders vertical H.264 MP4 with Blender 3.6+ and system FFmpeg.
- Kaggle notebook export: packages the current edited story and Blender scene builder into a downloadable `.ipynb`. Import it into Kaggle Notebooks, enable Internet (and optionally a GPU if available), run the cells, then download the MP4 from the notebook output. Uploading, starting the session, and downloading are manual. Kaggle availability, session limits, and quotas apply; this is not an automatic or unlimited render service.
- Blender export is an optional local handoff; it does not provide a hosted GPU or unlimited cloud compute. SheepIt uploads remain manual and subject to their own quotas and policies.
- Local browser recording, 540 × 960 at 24 FPS on compact screens and 720 × 1280 at 30 FPS on larger screens.
- Rendered video files stored in IndexedDB where browser storage permits; titles and render metadata are also kept locally. Saved videos can be downloaded again or removed from the library.
- MP4 conversion through the included Python helper when FFmpeg is installed; otherwise a supported browser format (normally WebM) is downloaded.
- Same-origin app shell cached through a service worker. The Three.js engine is loaded from jsDelivr, so an internet connection is required to load the 3D renderer.

## Run locally

Requires Python 3.9+ and a modern browser (Chrome or Edge recommended).

```bash
python3 server.py
```

Open `http://localhost:8000`. On Windows, `python server.py` is also supported.

Run the project checks with `npm test` (Node.js and Python are required).

For MP4 conversion, install FFmpeg and ensure `ffmpeg` is available on PATH before starting the server. If FFmpeg is unavailable or the app is hosted on a static-only service, the export remains WebM. The conversion helper accepts requests only from the same device (loopback); remote requests are rejected to prevent public FFmpeg resource abuse. It does not send videos to a third-party service.

## Important limitations

- Story generation uses included editable English and Turkish templates, not a hosted language model. Turkish coverage applies to the bundled story templates; custom text remains exactly as entered.
- The scene renderer uses original CC0 blocky game characters, not official Roblox avatars or Roblox Studio assets. Their proportions are stylized and toy-like, not exact Roblox R15 models. Blender exports now add custom clothing details, hair, character accessories, articulated limb pivots, themed sets, cinematic lighting and camera-shot variety.
- Three.js is loaded from the pinned jsDelivr CDN URL. If that CDN is unreachable or WebGL is unavailable, the 3D preview cannot initialize.
- Browser speech synthesis is a preview feature only. Browsers do not provide a reliable way to capture those voices into the canvas recording. To include narration, upload an audio file you have the right to use.
- No AI voice cloning, automatic multi-character TTS, lip-sync, user-uploaded 3D rigs, YouTube publishing, or channel analytics are included yet.
- IndexedDB is subject to the browser's storage quota and may be cleared by the user or browser. If video storage is full, the immediate download still works but a reusable local-library copy may not be saved.
- MP4 availability depends on browser support or local FFmpeg.

## Project structure

- `index.html` — application interface
- `styles.css` — responsive dark theme
- `app.js` — interactions, preview, video rendering, browser storage
- `story-engine.js` — story templates and scene setup
- `scene-engine.js` — Three.js WebGL scene, cached GLB cast selection, rig animations, bone-attached details, cinematic camera, environments and video-safe caption overlay
- `audio-engine.js` — generated ambient audio and narration mixing
- `server.py` — static server and optional local FFmpeg conversion endpoint
- `service-worker.js` — offline app shell
- `KURULUM-TR.md` — Turkish setup guide
- `tests/` — story engine and local HTTP server tests
