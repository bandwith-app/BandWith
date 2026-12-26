/** A file over 50 MB is refused where it is picked, before anything reads it. */
import { afterEach, expect, it, vi } from 'vitest';
import { clockFromClick, clockFromMidi } from '../clockFiles';
import { resizeImageToDataUrl } from '../imageResize';
import { meterOf } from '../meter';
import { readPicked } from '../pages/pick';
import { prepareSongFile } from '../services/songFiles';
import { readScoreFile } from '../services/songScores';
import { uploadBandBrandingAsset } from '../services/pricing';

const MB = 1024 * 1024;
/** Its size as the phone says it; read, it tells on whoever read it. */
function huge(name: string, type: string, mb = 51) {
  const f = new File([new Uint8Array(4)], name, { type });
  const read = vi.fn(async () => new ArrayBuffer(4));
  Object.defineProperties(f, { size: { value: mb * MB }, arrayBuffer: { value: read }, slice: { value: () => new Blob([new Uint8Array(16)]) } });
  return { f, read };
}
afterEach(() => vi.unstubAllGlobals());

it('a recording', async () => {
  const { f, read } = huge('take.mp3', 'audio/mpeg');
  expect((await prepareSongFile(f)).error).toMatch(/50 MB/);
  expect(read).not.toHaveBeenCalled();
});
it('a click track and a MIDI file', async () => {
  const click = huge('click.wav', 'audio/wav');
  expect(await clockFromClick(click.f, 120)).toEqual({ problem: 'tooLarge' });
  expect(click.read).not.toHaveBeenCalled();
  const midi = huge('song.mid', 'audio/midi');
  expect(await clockFromMidi(midi.f, meterOf('4/4'))).toEqual({ problem: 'tooLarge' });
  expect(midi.read).not.toHaveBeenCalled();
});
it('a digital score', async () => {
  const { f, read } = huge('song.musicxml', 'text/xml', 21);
  expect(await readScoreFile(f)).toEqual({ file: null, problem: 'too-large' });
  expect(read).not.toHaveBeenCalled();
});
it('a photo: of a page, of the band, its logo', async () => {
  const seen = vi.fn(() => 'blob:x');
  vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: seen, revokeObjectURL: () => {} }));
  const page = huge('page.jpg', 'image/jpeg');
  await expect(readPicked([page.f], () => {})).rejects.toThrow(/too large/);
  await expect(resizeImageToDataUrl(huge('band.jpg', 'image/jpeg').f)).rejects.toThrow('too large');
  await expect(uploadBandBrandingAsset('default', huge('logo.png', 'image/png').f, 'logo')).rejects.toThrow('Image too large');
  expect(seen).not.toHaveBeenCalled();
  expect(page.read).not.toHaveBeenCalled();
});
