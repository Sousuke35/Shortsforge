import test from 'node:test';
import assert from 'node:assert/strict';
import { createStory, createBlankScene } from '../story-engine.js';
import { localizeStory } from '../story-locales.js';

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
  assert.match(template, /image_settings\.file_format = 'PNG'/);
  assert.match(template, /'-c:v', 'libx264'/);
  assert.match(template, /shortsforge-render\.mp4/);
  assert.match(template, /def build_environment\(/);
  assert.match(template, /def animate_character\(/);
  assert.match(template, /wizard hat/);
  assert.match(template, /robot head antenna/);
  assert.match(template, /caption backing/);
  assert.match(template, /camera\.keyframe_insert\(data_path='rotation_euler'/);
  assert.match(template, /eevee\.taa_render_samples = 64/);
});

test('Kaggle notebook packages the story script and a manual free-session workflow', async () => {
  const { buildKaggleNotebook } = await import('../tools/kaggle-notebook.js');
  const blenderTemplate = await (await import('node:fs/promises')).readFile(new URL('../tools/blender_render.py', import.meta.url), 'utf8');
  const notebook = buildKaggleNotebook({ title: 'Test Short', scenes: [{ title: 'Opening', duration: 5 }] }, blenderTemplate);
  assert.equal(notebook.nbformat, 4);
  assert.ok(notebook.cells.some((cell) => cell.source.join('').includes('apt-get install')));
  assert.ok(notebook.cells.some((cell) => cell.source.join('').includes('blender -b --python')));
  assert.ok(notebook.cells.some((cell) => cell.source.join('').includes('script_b64 =') && cell.source.join('').includes('base64.b64decode')));
  const renderCell = notebook.cells.find((cell) => cell.source.join('').includes('blender -b --python'));
  const downloadCell = notebook.cells.at(-1).source.join('');
  const installCell = notebook.cells.find((cell) => cell.source.join('').includes('apt-get install')).source.join('');
  const encodedScript = notebook.cells.find((cell) => cell.source.join('').includes('script_b64 =')).source.join('').match(/script_b64 = "([^"]+)"/)[1];
  assert.equal(Buffer.from(encodedScript, 'base64').toString('utf8'), blenderTemplate);
  assert.match(blenderTemplate, /shortsforge-render\.mp4/);
  assert.match(renderCell.source.join(''), /shortsforge_render\.py/);
  assert.match(installCell, /blender --version/);
  assert.match(installCell, /ffmpeg -version/);
  assert.match(downloadCell, /FileLink/);
  assert.match(downloadCell, /shortsforge-render\.mp4/);
  assert.doesNotThrow(() => JSON.parse(JSON.stringify(notebook)));
});

test('localizes every built-in story genre into Turkish without losing scene metadata', () => {
  for (const genre of genres) {
    const english = createStory({ genre, length: 60 });
    const turkish = localizeStory(english, 'tr');
    assert.equal(turkish.locale, 'tr');
    assert.equal(turkish.scenes.length, english.scenes.length);
    assert.notEqual(turkish.title, english.title);
    for (let index = 0; index < turkish.scenes.length; index++) {
      assert.notEqual(turkish.scenes[index].title, english.scenes[index].title);
      assert.notEqual(turkish.scenes[index].narration, english.scenes[index].narration);
      assert.ok(turkish.scenes[index].caption.length > 0);
      assert.equal(turkish.scenes[index].duration, english.scenes[index].duration);
      assert.equal(turkish.scenes[index].mood, english.scenes[index].mood);
    }
  }
});

test('keeps English stories unchanged and marks the locale', () => {
  const story = createStory({ genre: 'mystery', length: 30 });
  const localized = localizeStory(story, 'en');
  assert.equal(localized.locale, 'en');
  assert.equal(localized.title, story.title);
  assert.deepEqual(localized.scenes, story.scenes);
});
