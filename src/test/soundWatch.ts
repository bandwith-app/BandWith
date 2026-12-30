/**
 * Android, with the count's sound on: everything that starts a sound is written down, so a screen that only opened
 * can be held to none (a start of any file, an empty one too, takes the sound from other apps for a moment).
 */
import { vi } from 'vitest';

export function watchSound(): string[] {
  const heard: string[] = [];
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 15) Chrome');
  localStorage.setItem('bw.countin.prefs', JSON.stringify({ sound: 'click', speaker: true }));
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => void heard.push('a player'));
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.stubGlobal('Audio', function () {
    const el = document.createElement('audio');
    Object.defineProperty(el, 'src', { set: () => queueMicrotask(() => el.dispatchEvent(new Event('canplay'))), get: () => '' });
    return el;
  });
  URL.createObjectURL = () => 'blob:watched';
  URL.revokeObjectURL = () => {};
  const node = (): object => ({ connect: (to: unknown) => to, start: () => heard.push('web audio'), stop() {}, pan: { value: 0 }, frequency: { value: 0, setValueAtTime() {} }, gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} } });
  vi.stubGlobal('AudioContext', function () {
    return { currentTime: 0, state: 'running', destination: {}, resume: async () => {}, addEventListener() {}, createOscillator: node, createBufferSource: node, createGain: node, createStereoPanner: node };
  });
  return heard;
}
