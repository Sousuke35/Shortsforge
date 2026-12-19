import { createStory, createBlankScene } from './story-engine.js';
import { drawScene } from './scene-engine.js';
import { AudioEngine } from './audio-engine.js';
import { buildKaggleNotebook } from './tools/kaggle-notebook.js';
import { localizeStory } from './story-locales.js';


const $ = (selector) => document.querySelector(selector);
const state = {
  mode: 'review', story: null, scenes: [], selectedScene: 0,
  previewing: false, previewStartedAt: 0, previewElapsed: 0, previewRaf: 0,
  currentVideoUrl: '', currentAudioUrl: '', history: loadHistory(), voice: null, locale: 'en'
};
const canvas = $('#scene-canvas');
const isCompactDevice = window.matchMedia('(max-width: 520px)').matches;
const renderFps = isCompactDevice ? 24 : 30;
if (isCompactDevice) { canvas.width = 540; canvas.height = 960; const resolution = document.querySelector('.render-resolution'); if (resolution) resolution.textContent = '540 × 960 · MOBILE'; }
const audioPlayer = $('#narration-player');
const audioEngine = new AudioEngine(audioPlayer);
let renderAbort = false;
let toastTimer = 0;

function loadHistory() {
  try {
    const stored = JSON.parse(localStorage.getItem('shortsforge-history') || '[]');
    return Array.isArray(stored) ? stored.filter((item) => item && typeof item.id === 'string' && typeof item.title === 'string' && typeof item.createdAt === 'string').slice(0, 30) : [];
  } catch { return []; }
}
function persistHistory() { try { localStorage.setItem('shortsforge-history', JSON.stringify(state.history.slice(0, 30))); } catch { /* Private browsing may disable storage. */ } }

const VIDEO_DB_NAME = 'shortsforge-video-library';
const VIDEO_STORE_NAME = 'videos';
function openVideoDatabase() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) { reject(new Error('Persistent video storage is not available in this browser.')); return; }
    const request = indexedDB.open(VIDEO_DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(VIDEO_STORE_NAME)) db.createObjectStore(VIDEO_STORE_NAME, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open the local video library.'));
  });
}
async function storeVideo(record, blob) {
  const db = await openVideoDatabase();
  try {
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(VIDEO_STORE_NAME, 'readwrite');
      transaction.objectStore(VIDEO_STORE_NAME).put({ ...record, blob });
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error('Could not save this video locally.'));
      transaction.onabort = () => reject(transaction.error || new Error('Saving this video was cancelled.'));
    });
  } finally { db.close(); }
  await pruneStoredVideos(state.history.map((item) => item.id));
}
async function pruneStoredVideos(keepIds) {
  const db = await openVideoDatabase();
  try {
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(VIDEO_STORE_NAME, 'readwrite');
      const store = transaction.objectStore(VIDEO_STORE_NAME);
      const request = store.getAllKeys();
      request.onsuccess = () => {
        const keep = new Set(keepIds);
        request.result.forEach((key) => { if (!keep.has(key)) store.delete(key); });
      };
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error('Could not tidy the local video library.'));
    });
  } finally { db.close(); }
}
async function readStoredVideo(id) {
  const db = await openVideoDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(VIDEO_STORE_NAME, 'readonly');
      const request = transaction.objectStore(VIDEO_STORE_NAME).get(id);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error || new Error('Could not read the saved video.'));
    });
  } finally { db.close(); }
}
async function removeStoredVideo(id = null) {
  const db = await openVideoDatabase();
  try {
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(VIDEO_STORE_NAME, 'readwrite');
      const store = transaction.objectStore(VIDEO_STORE_NAME);
      if (id) store.delete(id); else store.clear();
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error('Could not update the local video library.'));
    });
  } finally { db.close(); }
}
async function downloadStoredVideo(id) {
  try {
    const record = await readStoredVideo(id);
    if (!record?.blob) { showToast('This older video was not saved in the local library. Render it again to keep a reusable copy.', 'error'); return; }
    const url = URL.createObjectURL(record.blob);
    const link = document.createElement('a'); link.href = url;
    link.download = `${(record.title || 'shortsforge-video').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'shortsforge-video'}.${record.type === 'MP4' ? 'mp4' : 'webm'}`;
    document.body.append(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) { showToast(error.message || 'Could not retrieve the saved video.', 'error'); }
}

function persistDraft() {
  try { localStorage.setItem('shortsforge-draft', JSON.stringify({ title: $('#video-title').value, genre: $('#genre').value, length: $('#length').value, mode: state.mode, locale: $('#story-language').value, scenes: state.scenes })); }
  catch { showToast('Browser storage is full. The current draft is still available until you close this tab.', 'error'); }
}
function restoreDraft() {
  try {
    const draft = JSON.parse(localStorage.getItem('shortsforge-draft') || 'null');
    if (!draft || !Array.isArray(draft.scenes) || !draft.scenes.length) return;
    state.scenes = draft.scenes; state.selectedScene = 0; state.mode = draft.mode === 'auto' ? 'auto' : 'review';
    if (draft.title) $('#video-title').value = draft.title;
    if (draft.genre) $('#genre').value = draft.genre;
    if (draft.length) $('#length').value = draft.length;
    if (draft.locale === 'tr' || draft.locale === 'en') { $('#story-language').value = draft.locale; state.locale = draft.locale; updateLanguageLabel(); }
    document.querySelectorAll('.workflow-option').forEach((button) => button.classList.toggle('selected', button.dataset.mode === state.mode));
  } catch { try { localStorage.removeItem('shortsforge-draft'); } catch { /* Opaque origins and private tabs may block storage. */ } }
}
function updateLanguageLabel() {
  const label = $('#story-language-label');
  if (label) label.textContent = $('#story-language').value === 'tr' ? 'TÜRKÇE' : 'ENGLISH';
}
function showToast(message, type = 'info') {
  const toast = $('#toast'); toast.textContent = message; toast.className = `toast show ${type === 'error' ? 'error' : ''}`;
  window.clearTimeout(toastTimer); toastTimer = window.setTimeout(() => toast.classList.remove('show'), 3300);
}
function safeText(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}
function setView(name) {
  document.querySelectorAll('.view').forEach((view) => view.classList.toggle('active', view.id === `view-${name}`));
  document.querySelectorAll('.nav-item').forEach((item) => item.classList.toggle('active', item.dataset.view === name));
  $('#crumb-current').textContent = name === 'create' ? 'Create video' : name === 'library' ? 'My videos' : 'Settings';
  if (name === 'library') renderLibrary();
}
function getTotalDuration() { return state.scenes.reduce((sum, scene) => sum + Math.max(1, Number(scene.duration) || 1), 0); }
function currentSceneAt(seconds) {
  let cursor = 0;
  for (let index = 0; index < state.scenes.length; index++) {
    const duration = Math.max(1, Number(state.scenes[index].duration) || 1);
    if (seconds < cursor + duration || index === state.scenes.length - 1) return { scene: state.scenes[index], index, local: seconds - cursor, cursor };
    cursor += duration;
  }
  return null;
}
function updatePreviewFrame() {
  if (!state.scenes.length) {
    drawScene(canvas, { mood: 'mystery', setting: 'neon city', caption: '' }, 0, 0, 0).catch((error) => console.warn('3D preview is waiting for its character engine.', error));
    $('#stage-caption').textContent = 'Your story will appear here.';
    $('#preview-scene-label').textContent = 'Waiting for story';
    $('#preview-time').textContent = '00:00 / 00:00';
    $('#preview-progress').style.width = '0%';
    return;
  }
  const active = currentSceneAt(state.previewing ? state.previewElapsed : getSceneStart(state.selectedScene));
  if (!active) return;
  const total = getTotalDuration();
  drawScene(canvas, active.scene, active.index, active.local, state.previewing ? state.previewElapsed / total : 0).catch((error) => showToast(error.message || '3D characters could not be loaded.', 'error'));
  $('#stage-caption').textContent = active.scene.caption || active.scene.title;
  $('#preview-scene-label').textContent = `Scene ${active.index + 1} / ${state.scenes.length} · ${active.scene.title}`;
  $('#preview-time').textContent = `${formatTime(state.previewing ? state.previewElapsed : getSceneStart(state.selectedScene))} / ${formatTime(total)}`;
  $('#preview-progress').style.width = `${Math.min(100, (state.previewing ? state.previewElapsed : getSceneStart(state.selectedScene)) / total * 100)}%`;
}
function getSceneStart(index) { return state.scenes.slice(0, index).reduce((sum, scene) => sum + Number(scene.duration || 1), 0); }
function formatTime(seconds) { const n = Math.max(0, Math.floor(seconds)); return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`; }
function stopPreview() { state.previewing = false; cancelAnimationFrame(state.previewRaf); $('#play-preview').textContent = '▶'; }
function previewTick(timestamp) {
  if (!state.previewing) return;
  if (!state.previewStartedAt) state.previewStartedAt = timestamp - state.previewElapsed * 1000;
  state.previewElapsed = Math.min(getTotalDuration(), (timestamp - state.previewStartedAt) / 1000);
  const active = currentSceneAt(state.previewElapsed);
  if (active && active.index !== state.lastPreviewScene) { state.lastPreviewScene = active.index; }
  updatePreviewFrame();
  if (state.previewElapsed >= getTotalDuration()) { stopPreview(); state.previewElapsed = 0; updatePreviewFrame(); return; }
  state.previewRaf = requestAnimationFrame(previewTick);
}
function startPreview() {
  if (!state.scenes.length) { showToast('Generate a story before previewing.', 'error'); return; }
  if (state.previewing) { stopPreview(); return; }
  state.previewing = true; state.previewStartedAt = 0; state.previewElapsed = 0; state.lastPreviewScene = -1;
  $('#play-preview').textContent = 'Ⅱ'; state.previewRaf = requestAnimationFrame(previewTick);
}
function renderSceneCards() {
  const list = $('#scene-list');
  $('#scene-count').textContent = `${state.scenes.length} SCENES`;
  $('#empty-scenes').hidden = state.scenes.length > 0;
  $('#add-scene').disabled = state.scenes.length === 0; $('#speak-scene').disabled = state.scenes.length === 0;
  $('#render-video').disabled = state.scenes.length === 0; $('#speak-scene').disabled = state.scenes.length === 0;
  list.innerHTML = state.scenes.map((scene, index) => `
    <article class="scene-card ${index === state.selectedScene ? 'selected' : ''}" data-scene-card="${index}">
      <div class="scene-card-top"><span class="scene-number">${String(index + 1).padStart(2, '0')}</span><input class="scene-title-input" data-field="title" data-index="${index}" aria-label="Scene ${index + 1} title" value="${safeText(scene.title)}" maxlength="60"><span class="scene-time">${Math.round(scene.duration)}s</span><button class="scene-delete" data-delete-scene="${index}" title="Delete scene" aria-label="Delete scene">×</button></div>
      <div class="scene-fields"><label for="narration-${index}">NARRATION</label><textarea id="narration-${index}" data-field="narration" data-index="${index}" maxlength="500">${safeText(scene.narration)}</textarea><label for="caption-${index}">ON-SCREEN CAPTION</label><textarea id="caption-${index}" data-field="caption" data-index="${index}" maxlength="90">${safeText(scene.caption)}</textarea></div>
    </article>`).join('');
  updatePreviewFrame();
}
function newStory() {
  const customTitle = $('#video-title').value.trim();
  const locale = $('#story-language').value;
  const story = localizeStory(createStory({ genre: $('#genre').value, length: Number($('#length').value) }), locale);
  if (customTitle) story.title = customTitle;
  state.locale = locale;
  state.story = story; state.scenes = story.scenes; state.selectedScene = 0; state.previewElapsed = 0;
  $('#video-title').value = story.title;
  renderSceneCards(); stopPreview(); persistDraft(); showToast(`${story.scenes.length} scenes created. Edit them before rendering.`);
  if (state.mode === 'auto') renderVideo();
}
function setMode(mode) {
  state.mode = mode;
  document.querySelectorAll('.workflow-option').forEach((button) => button.classList.toggle('selected', button.dataset.mode === mode));
  persistDraft();
  if (mode === 'auto') showToast('Auto mode: Generate story starts the render automatically.');
  else showToast('Review mode: edit your storyboard before exporting.');
}
function updateSceneField(target) {
  const index = Number(target.dataset.index);
  const field = target.dataset.field;
  if (!state.scenes[index] || !field) return;
  state.scenes[index][field] = target.value;
  const card = target.closest('.scene-card');
  if (card) card.classList.add('edited');
  if (index === state.selectedScene && !state.previewing) updatePreviewFrame();
  persistDraft();
}
function chooseScene(index) {
  state.selectedScene = index; stopPreview();
  document.querySelectorAll('.scene-card').forEach((card, i) => card.classList.toggle('selected', i === index));
  updatePreviewFrame();
}
function addScene() {
  if (!state.scenes.length) return;
  state.scenes.push(createBlankScene(state.scenes.length)); state.selectedScene = state.scenes.length - 1;
  renderSceneCards(); persistDraft(); const card = document.querySelector(`[data-scene-card="${state.selectedScene}"]`); card?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
function deleteScene(index) {
  if (state.scenes.length <= 1) { showToast('A story needs at least one scene.', 'error'); return; }
  state.scenes.splice(index, 1); persistDraft(); state.selectedScene = Math.max(0, Math.min(state.selectedScene, state.scenes.length - 1)); renderSceneCards();
}
function populateVoices() {
  const selector = $('#voice-select');
  if (!('speechSynthesis' in window)) { selector.disabled = true; return; }
  const fill = () => {
    const languagePattern = $('#story-language').value === 'tr' ? /^tr/i : /^en/i;
    const voices = speechSynthesis.getVoices().filter((voice) => languagePattern.test(voice.lang));
    const current = selector.value;
    selector.innerHTML = '<option value="">Default browser voice</option>' + voices.map((voice, index) => `<option value="${index}">${safeText(voice.name)} (${safeText(voice.lang)})</option>`).join('');
    if ([...selector.options].some((option) => option.value === current)) selector.value = current;
  };
  fill(); speechSynthesis.onvoiceschanged = fill;
}
function speakScene() {
  const scene = state.scenes[state.selectedScene];
  if (!scene) { showToast('Generate a story first.', 'error'); return; }
  if (!('speechSynthesis' in window)) { showToast('Speech preview is not supported by this browser.', 'error'); return; }
  const utterance = new SpeechSynthesisUtterance(scene.narration);
  const voiceIndex = $('#voice-select').value;
  const languagePattern = $('#story-language').value === 'tr' ? /^tr/i : /^en/i;
  const voices = speechSynthesis.getVoices().filter((voice) => languagePattern.test(voice.lang));
  utterance.lang = $('#story-language').value === 'tr' ? 'tr-TR' : 'en-US';
  if (voiceIndex !== '' && voices[Number(voiceIndex)]) utterance.voice = voices[Number(voiceIndex)];
  utterance.rate = 1.02; utterance.pitch = 1.0; speechSynthesis.cancel(); speechSynthesis.speak(utterance);
}
function pickMimeType() {
  if (!window.MediaRecorder) throw new Error('MediaRecorder is not supported. Try a current version of Chrome, Edge, or Firefox.');
  const options = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4'];
  return options.find((type) => MediaRecorder.isTypeSupported(type)) || '';
}
function setProgress(percent, status) {
  $('#render-progress-wrap').hidden = false; $('#render-percent').textContent = `${Math.round(percent)}%`;
  $('#render-status').textContent = status; $('#render-bar-fill').style.width = `${Math.max(0, Math.min(100, percent))}%`;
}
function stopAllMedia() { audioEngine.stop(); if ('speechSynthesis' in window) speechSynthesis.cancel(); }
async function convertToMp4(blob) {
  try {
    const response = await fetch('/convert', { method: 'POST', headers: { 'Content-Type': blob.type || 'video/webm' }, body: blob });
    if (!response.ok) return null;
    const contentType = response.headers.get('Content-Type') || '';
    if (!contentType.includes('video/mp4')) return null;
    return await response.blob();
  } catch { return null; }
}
async function downloadBlob(blob, title) {
  if (state.currentVideoUrl) URL.revokeObjectURL(state.currentVideoUrl);
  state.currentVideoUrl = URL.createObjectURL(blob);
  const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
  const link = $('#download-video'); link.href = state.currentVideoUrl;
  link.download = `${(title || 'shortsforge-video').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'shortsforge-video'}.${ext}`;
  link.hidden = false; link.textContent = `Download ${ext.toUpperCase()} video ↗`;
  const item = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, title, type: ext.toUpperCase(), createdAt: new Date().toISOString() };
  state.history.unshift(item); state.history = state.history.slice(0, 30); persistHistory(); renderLibrary();
  try {
    await storeVideo(item, blob);
    showToast(`Video saved to your local library (${ext.toUpperCase()}).`);
  } catch (error) {
    console.warn('ShortsForge could not persist the rendered video:', error);
    showToast('Video downloaded, but browser storage could not keep a library copy.');
  }
}

async function renderVideo() {
  if (!state.scenes.length || renderAbort) return;
  stopPreview(); stopAllMedia();
  $('#render-video').disabled = true; $('#generate-story').disabled = true; $('#download-video').hidden = true;
  setProgress(0, 'Preparing the local render…');
  let recorder; let stream; let chunks = [];
  try {
    const mimeType = pickMimeType();
    const firstFrame = currentSceneAt(0);
    if (firstFrame) {
      setProgress(2, 'Loading 3D cast and preparing the cinematic scene…');
      await drawScene(canvas, firstFrame.scene, firstFrame.index, firstFrame.local, 0);
    }
    const audioStream = await audioEngine.ensure();
    const canvasStream = canvas.captureStream(renderFps);
    stream = new MediaStream([...canvasStream.getVideoTracks(), ...audioEngine.getAudioTracks()]);
    recorder = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: isCompactDevice ? 2_500_000 : 5_500_000 } : { videoBitsPerSecond: isCompactDevice ? 2_500_000 : 5_500_000 });
    const totalDuration = getTotalDuration();
    const renderStart = performance.now();
    let lastRenderedScene = -1;
    let renderError = null;
    const tick = async () => {
      const elapsed = Math.min(totalDuration, (performance.now() - renderStart) / 1000);
      const active = currentSceneAt(elapsed);
      if (active) {
        if (active.index !== lastRenderedScene) {
          if (lastRenderedScene >= 0) audioEngine.playTransition(active.index);
          lastRenderedScene = active.index;
        }
        try {
          await drawScene(canvas, active.scene, active.index, active.local, elapsed / totalDuration);
        } catch (error) {
          renderError = error;
          if (recorder.state === 'recording') recorder.stop();
          return;
        }
        $('#stage-caption').textContent = active.scene.caption || active.scene.title;
        const percent = elapsed / totalDuration * 100;
        setProgress(percent, `Rendering scene ${active.index + 1} of ${state.scenes.length}…`);
      }
      if (elapsed < totalDuration && recorder.state === 'recording') requestAnimationFrame(tick);
      else if (recorder.state === 'recording') recorder.stop();
    };
    const finished = new Promise((resolve, reject) => {
      recorder.ondataavailable = (event) => { if (event.data?.size) chunks.push(event.data); };
      recorder.onerror = (event) => reject(event.error || new Error('The video recorder stopped unexpectedly.'));
      recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || mimeType || 'video/webm' }));
    });
    recorder.start(1000);
    audioEngine.startMusic();
    if (audioPlayer.src) await audioEngine.startNarration();
    requestAnimationFrame(tick);
    const rawBlob = await finished;
    if (renderError) throw renderError;
    stream.getTracks().forEach((track) => track.stop());
    audioEngine.stop();
    setProgress(96, rawBlob.type.includes('mp4') ? 'Finalizing MP4…' : 'Checking for local MP4 conversion…');
    let finalBlob = rawBlob;
    if (!rawBlob.type.includes('mp4')) {
      const mp4Blob = await convertToMp4(rawBlob);
      if (mp4Blob) finalBlob = mp4Blob;
    }
    await downloadBlob(finalBlob, $('#video-title').value.trim() || 'Untitled Short');
    setProgress(100, 'Video ready on this device.');
    const converted = finalBlob.type.includes('mp4');
    $('#export-note').textContent = converted ? 'MP4 export completed on this device. Your video was not uploaded to a cloud service.' : 'Browser export complete as WebM. For MP4, run the included local FFmpeg helper and render again.';
    showToast(converted ? 'Your MP4 is ready.' : 'Your video is ready as WebM.');
  } catch (error) {
    console.error(error); setProgress(0, 'Render could not complete.');
    showToast(error.message || 'Something went wrong during rendering.', 'error');
  } finally {
    if (stream) stream.getTracks().forEach((track) => track.stop());
    audioEngine.stop(); $('#render-video').disabled = state.scenes.length === 0; $('#generate-story').disabled = false; renderAbort = false; updatePreviewFrame();
  }
}

function renderLibrary() {
  const container = $('#library-list');
  if (!state.history.length) {
    container.innerHTML = '<div class="empty-library"><div class="empty-icon">▤</div><b>No videos rendered yet</b><p>Your exports will appear here after the first render.</p><button class="secondary-button" data-go-create>Start a story</button></div>';
    return;
  }
  container.innerHTML = state.history.map((item) => `<div class="library-card"><div class="library-thumb-placeholder">▶</div><div><b>${safeText(item.title)}</b><small>${safeText(item.type)} · ${new Date(item.createdAt).toLocaleString()}</small><a href="#" data-download-history="${safeText(item.id)}">Download saved video</a><button class="library-delete" type="button" data-delete-history="${safeText(item.id)}" aria-label="Remove ${safeText(item.title)} from library">Remove</button></div></div>`).join('');
}

function loadAudioFile(file) {
  if (!file) return;
  if (!file.type.startsWith('audio/')) { showToast('Choose a valid audio file.', 'error'); return; }
  if (file.size <= 0 || file.size > 25 * 1024 * 1024) { showToast('Audio files must be between 1 byte and 25 MB for mobile-friendly rendering.', 'error'); return; }
  if (state.currentAudioUrl) URL.revokeObjectURL(state.currentAudioUrl);
  state.currentAudioUrl = URL.createObjectURL(file);
  audioPlayer.pause(); audioPlayer.src = state.currentAudioUrl; audioPlayer.load();
  $('#audio-file-name').textContent = `${file.name} · ${(file.size / 1024 / 1024).toFixed(1)} MB`;
  showToast('Narration audio loaded. It will be mixed into the export.');
}


async function exportBlenderProject() {
  if (!state.scenes.length) { showToast('Generate a story before exporting a Blender project.', 'error'); return; }
  const button = $('#export-blender');
  button.disabled = true;
  button.textContent = 'Preparing Blender project…';
  try {
    const response = await fetch('./tools/blender_render.py', { cache: 'no-store' });
    if (!response.ok) throw new Error('The Blender render template could not be loaded. Refresh the app and try again.');
    const template = await response.text();
    const project = {
      format: 'shortsforge-blender-project',
      version: 1,
      title: $('#video-title').value.trim() || 'ShortsForge story',
      genre: $('#genre').value,
      fps: 24,
      resolution: [720, 1280],
      scenes: state.scenes.map((scene) => ({
        title: String(scene.title || '').slice(0, 120),
        narration: String(scene.narration || '').slice(0, 1000),
        caption: String(scene.caption || '').slice(0, 90),
        setting: String(scene.setting || 'neon city').slice(0, 80),
        duration: Math.max(1, Math.min(30, Number(scene.duration) || 5)),
        lead: String(scene.lead || 'Hero').slice(0, 40),
        partner: String(scene.partner || 'Friend').slice(0, 40),
        mood: ['mystery', 'horror', 'friendship', 'betrayal'].includes(scene.mood) ? scene.mood : 'mystery'
      }))
    };
    const pythonData = JSON.stringify(JSON.stringify(project));
    const script = template.replace('PROJECT_DATA = None  # PROJECT_DATA_PLACEHOLDER', `PROJECT_DATA = json.loads(${pythonData})`);
    if (script.includes('PROJECT_DATA_PLACEHOLDER')) throw new Error('The Blender template is incomplete. Please try again later.');
    const blob = new Blob([script], { type: 'text/x-python;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const slug = project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'shortsforge-story';
    link.href = url; link.download = `${slug}-blender-render.py`;
    document.body.append(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    showToast('Blender project script downloaded. Open it with Blender to build and render the scene.');
  } catch (error) {
    showToast(error.message || 'Could not export the Blender project.', 'error');
  } finally {
    button.disabled = false;
    button.textContent = 'Export Blender project';
  }
}

async function exportKaggleNotebook() {
  if (!state.scenes.length) { showToast('Generate a story before exporting a Kaggle notebook.', 'error'); return; }
  const button = $('#export-kaggle');
  button.disabled = true; button.textContent = 'Preparing Kaggle notebook…';
  try {
    const response = await fetch('./tools/blender_render.py', { cache: 'no-store' });
    if (!response.ok) throw new Error('The Blender render template could not be loaded. Refresh the app and try again.');
    const blenderScript = await response.text();
    const project = {
      format: 'shortsforge-blender-project', version: 1,
      title: $('#video-title').value.trim() || 'ShortsForge story', genre: $('#genre').value, fps: 24, resolution: [720, 1280],
      scenes: state.scenes.map((scene) => ({
        title: String(scene.title || '').slice(0, 120), narration: String(scene.narration || '').slice(0, 1000),
        caption: String(scene.caption || '').slice(0, 90), setting: String(scene.setting || 'neon city').slice(0, 80),
        duration: Math.max(1, Math.min(30, Number(scene.duration) || 5)), lead: String(scene.lead || 'Hero').slice(0, 40),
        partner: String(scene.partner || 'Friend').slice(0, 40),
        mood: ['mystery', 'horror', 'friendship', 'betrayal'].includes(scene.mood) ? scene.mood : 'mystery'
      }))
    };
    const notebook = buildKaggleNotebook(project, blenderScript);
    const blob = new Blob([JSON.stringify(notebook, null, 2)], { type: 'application/x-ipynb+json;charset=utf-8' });
    const url = URL.createObjectURL(blob); const link = document.createElement('a');
    const slug = project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'shortsforge-story';
    link.href = url; link.download = `${slug}-kaggle-render.ipynb`;
    document.body.append(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    showToast('Kaggle notebook downloaded. Import it into Kaggle Notebooks to render in a free session.');
  } catch (error) { showToast(error.message || 'Could not export the Kaggle notebook.', 'error'); }
  finally { button.disabled = false; button.textContent = 'Export Kaggle notebook'; }
}

// Navigation and primary actions.
document.querySelectorAll('.nav-item').forEach((button) => button.addEventListener('click', () => setView(button.dataset.view)));
document.addEventListener('click', (event) => {
  if (event.target.closest('[data-go-create]')) setView('create');
  const card = event.target.closest('[data-scene-card]');
  if (card && !event.target.matches('input,textarea,button')) chooseScene(Number(card.dataset.sceneCard));
  const deleteButton = event.target.closest('[data-delete-scene]'); if (deleteButton) deleteScene(Number(deleteButton.dataset.deleteScene));
  const historyLink = event.target.closest('[data-download-history]'); if (historyLink) { event.preventDefault(); downloadStoredVideo(historyLink.dataset.downloadHistory); }
  const deleteHistoryButton = event.target.closest('[data-delete-history]'); if (deleteHistoryButton) {
    const id = deleteHistoryButton.dataset.deleteHistory;
    state.history = state.history.filter((item) => item.id !== id); persistHistory(); renderLibrary();
    removeStoredVideo(id).catch((error) => { console.warn(error); showToast('The item was removed from the list, but its saved file could not be deleted.', 'error'); });
  }
});
document.querySelectorAll('.workflow-option').forEach((button) => button.addEventListener('click', () => setMode(button.dataset.mode)));
$('#generate-story').addEventListener('click', newStory);
$('#add-scene').addEventListener('click', addScene);
$('#scene-list').addEventListener('input', (event) => { if (event.target.dataset.field) updateSceneField(event.target); });
$('#scene-list').addEventListener('focusin', (event) => { const index = Number(event.target.dataset.index); if (Number.isInteger(index)) chooseScene(index); });
$('#play-preview').addEventListener('click', startPreview);
$('#restart-preview').addEventListener('click', () => { stopPreview(); state.previewElapsed = 0; state.selectedScene = 0; updatePreviewFrame(); });
$('#render-video').addEventListener('click', renderVideo);
$('#export-blender').addEventListener('click', exportBlenderProject);
$('#export-kaggle').addEventListener('click', exportKaggleNotebook);
$('#speak-scene').addEventListener('click', speakScene);
$('#narration-audio').addEventListener('change', (event) => loadAudioFile(event.target.files?.[0]));
$('#clear-history').addEventListener('click', async () => {
  if (!confirm('Clear ShortsForge render history, saved local videos, and the current draft? Downloaded copies in your device Downloads folder will not be deleted.')) return;
  state.history = []; persistHistory(); renderLibrary(); localStorage.removeItem('shortsforge-draft');
  try { await removeStoredVideo(); showToast('Local history and saved library videos cleared.'); }
  catch (error) { showToast('History was cleared, but some stored video data could not be removed.', 'error'); console.warn(error); }
});
$('#video-title').addEventListener('change', () => { if (state.story) state.story.title = $('#video-title').value; persistDraft(); });
$('#voice-select').addEventListener('change', () => { state.voice = $('#voice-select').value; });
$('#story-language').addEventListener('change', () => {
  if (state.story && $('#video-title').value.trim() === state.story.title) $('#video-title').value = '';
  state.story = null;
  state.locale = $('#story-language').value;
  updateLanguageLabel();
  populateVoices();
  persistDraft();
  showToast(state.locale === 'tr' ? 'Türkçe hikâye dili seçildi. Yeni hikâyeler Türkçe oluşturulacak.' : 'English story language selected. New stories will be generated in English.');
});
document.addEventListener('visibilitychange', () => { if (document.hidden && state.previewing) stopPreview(); });

restoreDraft();
populateVoices();
renderSceneCards();
renderLibrary();
updatePreviewFrame();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) { window.addEventListener('load', () => navigator.serviceWorker.register('./service-worker.js').catch(() => {})); }
