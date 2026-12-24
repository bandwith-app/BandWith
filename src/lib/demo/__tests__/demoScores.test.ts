import { expect, it } from 'vitest';
import { musicXmlForm } from '@/lib/musicxml';
import { scoreParts } from '@/lib/score/parts';
import file from '../../../../e2e/assets/scores/night-ferry.musicxml?raw';
import { addDemoScores } from '../fixtures/demoScores';
import { buildSeed } from '../seed';

it('the demo’s score row is what the app reads in its file', () => {
  const db = buildSeed();
  expect(addDemoScores(db)).toBe(true);
  expect(addDemoScores(db)).toBe(false);
  expect(db.song_scores[0].form).toEqual(musicXmlForm(file));
  expect(db.song_scores[0].parts).toEqual(scoreParts(file));
  // Everyone but the trumpet.
  expect(db.song_score_players.map((p) => p.part_id)).toEqual(['P1', 'P3', 'P4', 'P5', 'P6']);
});
