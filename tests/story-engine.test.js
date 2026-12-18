import test from 'node:test';
import assert from 'node:assert/strict';
import { createStory, createBlankScene } from '../story-engine.js';

const genres = ['mystery', 'horror', 'friendship', 'betrayal'];
const durations = [
  { seconds: 30, expectedScenes: 4 },
  { seconds: 45, expectedScenes: 5 },
  { seconds: 60, expectedScenes: 6 }
];

test('creates every supported genre at all supported durations', () => {
  for (const genre of genres) {
    for (const option of durations) {
      const story = createStory({ genre, length: option.seconds });
      assert.equal(story.genre, genre);
      assert.equal(story.length, option.seconds);
      assert.equal(story.scenes.length, option.expectedScenes);
      assert.ok(Math.abs(story.scenes.reduce((sum, scene) => sum + scene.duration, 0) - option.seconds) < 0.001);
      for (const scene of story.scenes) {
        assert.ok(scene.id);
        assert.ok(scene.title.trim());
        assert.ok(scene.narration.trim());
        assert.ok(scene.caption.trim());
        assert.equal(scene.mood, genre);
      }
    }
  }
});

test('uses a custom video title without changing the story scenes', () => {
  const story = createStory({ genre: 'mystery', length: 45, title: 'My Custom Short' });
  assert.equal(story.title, 'My Custom Short');
  assert.equal(story.scenes.length, 5);
});

test('creates a complete editable blank scene', () => {
  const scene = createBlankScene(3);
  assert.match(scene.title, /4/);
  assert.ok(scene.narration.length > 10);
  assert.ok(scene.caption.length > 0);
  assert.ok(scene.duration > 0);
});

test('Blender render template includes safe project-data injection point', async () => {
  const { readFile } = await import('node:fs/promises');
  const template = await readFile(new URL('../tools/blender_render.py', import.meta.url), 'utf8');
  assert.match(template, /PROJECT_DATA = None  # PROJECT_DATA_PLACEHOLDER/);
  assert.match(template, /bpy\.ops\.render\.render\(animation=True\)/);
  assert.match(template, /resolution_y = 1280/);
  assert.match(template, /ffmpeg\.codec = 'H264'/);
});

test('Kaggle notebook packages the story script and a manual free-session workflow', async () => {
  const { buildKaggleNotebook } = await import('../tools/kaggle-notebook.js');
  const notebook = buildKaggleNotebook({ title: 'Test Short', scenes: [{ title: 'Opening', duration: 5 }] }, 'PROJECT_DATA_PLACEHOLDER\\nprint("render")');
  assert.equal(notebook.nbformat, 4);
  assert.ok(notebook.cells.some((cell) => cell.source.join('').includes('apt-get install')));
  assert.ok(notebook.cells.some((cell) => cell.source.join('').includes('blender -b --python')));
  assert.ok(notebook.cells.some((cell) => cell.source.join('').includes('script_b64 =') && cell.source.join('').includes('base64.b64decode')));
  assert.ok(notebook.cells.some((cell) => cell.source.join('').includes('shortsforge-render.mp4')));
});