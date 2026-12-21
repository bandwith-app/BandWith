/**
 * Cases 49 and 50 (12-20 feedback, PT24). 49: a YouTube link left the app;
 * now the video stays small and visible next to the lyrics (YouTube's own
 * player: its rules forbid the sound alone). 50: uploaded files, some links
 * and Google Drive (in the app) played; Dropbox, OneDrive and Spotify did
 * not. Now a Dropbox, Drive or OneDrive share link plays like a file and
 * Spotify has its own player.
 */
import { describe, expect, it } from 'vitest';
import { directAudioUrl, RECORDING_SOURCES, spotifyEmbedUrl, youTubeEmbedUrl, youTubeId } from '../recordingLinks';
import { playableAudioUrl } from '../services/songFiles';

describe('50 share links play like a file', () => {
  it('Dropbox: the share page becomes the file itself (its key kept)', () => {
    expect(directAudioUrl('https://www.dropbox.com/scl/fi/abc123/new-take.mp3?rlkey=k9z&dl=0')).toBe(
      'https://www.dropbox.com/scl/fi/abc123/new-take.mp3?rlkey=k9z&dl=1',
    );
    expect(directAudioUrl('https://www.dropbox.com/s/abc123/new-take.mp3')).toBe('https://www.dropbox.com/s/abc123/new-take.mp3?dl=1');
  });

  it('OneDrive: the share link is read through its download address', () => {
    const url = 'https://1drv.ms/u/s!AkPq9xYz';
    const b64 = Buffer.from(url).toString('base64').replace(/=+$/, '').replace(/\//g, '_').replace(/\+/g, '-');
    expect(directAudioUrl(url)).toBe(`https://api.onedrive.com/v1.0/shares/u!${b64}/root/content`);
  });

  it('Google Drive as before; any other link as it is', () => {
    expect(directAudioUrl('https://drive.google.com/file/d/1abcdefghijklmnopqrstu/view?usp=sharing')).toBe(
      'https://drive.usercontent.google.com/download?id=1abcdefghijklmnopqrstu&export=download',
    );
    expect(directAudioUrl('https://example.com/take.mp3')).toBe('https://example.com/take.mp3');
  });

  it('the player uses it for every recording link', () => {
    expect(playableAudioUrl('https://www.dropbox.com/s/abc123/new-take.mp3?dl=0')).toBe('https://www.dropbox.com/s/abc123/new-take.mp3?dl=1');
  });

  it('Add a recording offers each way, saying what it does', () => {
    expect(RECORDING_SOURCES.map((s) => [s.key, s.label, s.hint ?? null])).toEqual([
      ['file', 'Upload a file', null],
      ['link', 'Dropbox or Drive link', 'Follows the lyrics'],
      ['youtube', 'YouTube', 'Video stays visible'],
      ['spotify', 'Spotify', 'Its own player'],
    ]);
  });
});

describe('49 YouTube stays visible; 50 Spotify has its own player', () => {
  it('a YouTube link of any shape plays in the privacy-enhanced player', () => {
    for (const url of [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://youtu.be/dQw4w9WgXcQ?t=12',
      'https://m.youtube.com/watch?v=dQw4w9WgXcQ&feature=share',
      'https://www.youtube.com/shorts/dQw4w9WgXcQ',
      'https://www.youtube.com/embed/dQw4w9WgXcQ',
    ])
      expect(youTubeId(url)).toBe('dQw4w9WgXcQ');
    expect(youTubeEmbedUrl('https://youtu.be/dQw4w9WgXcQ')).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?playsinline=1&rel=0');
    expect(youTubeId('https://example.com/watch?v=dQw4w9WgXcQ')).toBeNull();
  });

  it('a Spotify track (an id or a link) in Spotify’s player', () => {
    expect(spotifyEmbedUrl('4uLU6hMCjMI75M1A2tKUQC')).toBe('https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC');
    expect(spotifyEmbedUrl('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC?si=x')).toBe('https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC');
    expect(spotifyEmbedUrl('not a track')).toBeNull();
  });
});
