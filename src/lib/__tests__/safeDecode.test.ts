import { describe, it, expect } from 'vitest';
import { safeDecode } from '../safeDecode';
import { fileNameOf } from '@/app/components/songs/SongEditor';

// Audit of #725, L6: a link such as ".../100%.mp3" broke the song page.
describe('safeDecode', () => {
  it('decodes a file name; a stray % gives it back as it is', () => {
    expect(safeDecode('ferry%20lights.mp3')).toBe('ferry lights.mp3');
    expect(safeDecode('100%.mp3')).toBe('100%.mp3');
  });

  it('the song editor names such a file', () => {
    expect(fileNameOf('https://files.example/take/100%.mp3')).toBe('100%.mp3');
  });
});
