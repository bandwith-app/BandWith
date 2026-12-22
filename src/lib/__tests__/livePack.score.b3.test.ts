/** Case 46: Live and the rehearsal page get the song's score as a view, a band file or a link. */
import { describe, expect, it } from 'vitest';
import { songFromRow } from '../livePack';

const row = (chart_url: string | null) => ({ id: 'ss-1', song_id: 'song-1', song: { title: 'Ferry Lights', chart_url } });

describe('46 the score reaches Live', () => {
  it('a band file: kept for the pack and shown as the Score view', () => {
    const s = songFromRow(row('sb://song-files/b/charts/ferry.pdf'), 'Unknown Song');
    expect(s.chartRef).toBe('sb://song-files/b/charts/ferry.pdf');
    expect(s.score).toBe('sb://song-files/b/charts/ferry.pdf');
  });
  it('a link to another site: shown online, not kept', () => {
    const s = songFromRow(row('https://scores.example.com/ferry.pdf'), 'Unknown Song');
    expect(s.chartRef).toBeUndefined();
    expect(s.score).toBe('https://scores.example.com/ferry.pdf');
  });
  it('no score: no view', () => {
    expect(songFromRow(row(null), 'Unknown Song').score).toBeUndefined();
  });
});
