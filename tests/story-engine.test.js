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
