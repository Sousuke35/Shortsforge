#!/usr/bin/env node
import { writeFile } from 'node:fs/promises';
import { createStory } from '../story-engine.js';
import { localizeStory } from '../story-locales.js';

const allowedGenres = ['mystery', 'horror', 'friendship', 'betrayal'];
const args = new Map();
for (let index = 2; index < process.argv.length; index += 1) {
  const key = process.argv[index];
  if (!key.startsWith('--')) continue;
  const value = process.argv[index + 1];
  if (value && !value.startsWith('--')) {
    args.set(key.slice(2), value);
    index += 1;
  } else {
    args.set(key.slice(2), 'true');
  }
}

const genre = args.get('genre') || 'mystery';
const locale = args.get('locale') || 'en';
const length = Number(args.get('length') || 45);
const output = args.get('output');

if (!allowedGenres.includes(genre)) {
  throw new Error('Unsupported genre. Use mystery, horror, friendship, or betrayal.');
}
if (!['en', 'tr'].includes(locale)) {
  throw new Error('Unsupported locale. Use en or tr.');
}
if (![30, 45, 60].includes(length)) {
  throw new Error('Unsupported length. Use 30, 45, or 60 seconds.');
}
if (!output) {
  throw new Error('Missing --output path.');
}

const story = localizeStory(createStory({ genre, length }), locale);
const project = {
  format: 'shortsforge-blender-project',
  version: 1,
  title: story.title,
  genre,
  locale,
  fps: 24,
  resolution: [720, 1280],
  scenes: story.scenes.map((scene) => ({
    title: String(scene.title || '').slice(0, 120),
    narration: String(scene.narration || '').slice(0, 1000),
    caption: String(scene.caption || '').slice(0, 90),
    setting: String(scene.setting || 'neon city').slice(0, 80),
    duration: Math.max(1, Math.min(30, Number(scene.duration) || 5)),
    lead: String(scene.lead || 'Hero').slice(0, 40),
    partner: String(scene.partner || 'Friend').slice(0, 40),
    mood: allowedGenres.includes(scene.mood) ? scene.mood : genre
  }))
};

await writeFile(output, JSON.stringify(project, null, 2), 'utf8');
console.log(JSON.stringify({
  title: project.title,
  genre,
  locale,
  length,
  scenes: project.scenes.length,
  output
}));
