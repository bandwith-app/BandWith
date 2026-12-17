import { describe, it, expect } from 'vitest';
import { detailsChanges, encodeDetailsMessage, parseDetailsMessage } from './songDetailsSuggestion';

// Song editor (12-15, hub option A): a member's key / tempo / length suggestion
// travels as a note (no migration): readable words in the note, one line the
// app reads back in the message. Made-up song (New York).
describe('key, tempo or length in a suggestion note', () => {
  const song = { key: 'Bb', bpm: 92, duration_seconds: 214 };

  it('only what changed, round trip, with the member’s message', () => {
    const proposed = detailsChanges(song, { key: 'C', bpm: '96', durationSeconds: 214 });
    expect(proposed).toEqual({ key: 'C', bpm: 96 });
    const message = encodeDetailsMessage(proposed ?? {}, 'Since the spring');
    expect(message.length).toBeLessThan(1000);
    expect(parseDetailsMessage(message)).toEqual({ proposed: { key: 'C', bpm: 96 }, message: 'Since the spring' });
  });

  it('nothing changed: nothing to send', () => {
    expect(detailsChanges(song, { key: 'Bb', bpm: '92', durationSeconds: 214 })).toBeNull();
  });

  it('a plain message, or a broken line, is not a details suggestion', () => {
    expect(parseDetailsMessage('We end on the chorus twice')).toBeNull();
    expect(parseDetailsMessage(null)).toBeNull();
    expect(parseDetailsMessage('bw:details {oops')).toBeNull();
    expect(parseDetailsMessage('bw:details {"v":1,"bpm":"fast"}')).toBeNull();
  });

  it('a cleared length or tempo is a change to nothing', () => {
    expect(detailsChanges(song, { key: 'Bb', bpm: '', durationSeconds: undefined })).toEqual({ bpm: null, duration_seconds: null });
  });
});
