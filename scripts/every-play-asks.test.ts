/**
 * With the silent switch on, an iPhone or iPad is quiet unless the app asks for "playback" (lib/playbackSession)
 * before the sound. This reads the whole source for every place that makes a sound: the function it is in asks
 * first, or it is named below with why it needn't. A new Play that forgets fails here.
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const SRC = path.resolve(__dirname, '../src');

/** What makes a sound: a web audio source, an element's or a player's play(), the app's own sound helpers. */
const METHODS = new Set(['createOscillator', 'createBufferSource', 'createMediaElementSource', 'play', 'speak']);
const HELPERS = new Set(['playClick', 'playSound', 'sound']);

/** file#function → why it doesn't ask itself. */
const ASKED_ELSEWHERE: Record<string, string> = {
  'lib/liveAudio.ts#playClick': 'only reached through startAudioScheduler, which asks',
  'lib/liveAudio.ts#playSound': 'only reached through startAudioScheduler, which asks',
  'lib/liveAudio.ts#startAudioScheduler.pump': 'inside startAudioScheduler, after it asked',
  'lib/songSound.ts#playSong.lay': 'inside playSong, after it asked',
  'app/components/songs/editor/musicKeys.tsx#sound': 'its Play callers ask; the note keys must not',
  'app/components/songs/editor/PhraseBox.tsx#hear': 'a note key: never takes the sound from other apps',
  'lib/trackStart.ts#rehearse': 'Android only, a file with nothing in it',
  'lib/track/countRight.ts#onContext': 'only reached through countRight, which asks',
  'lib/track/countRight.ts#sayTicks': 'Android only, which has no such session',
  'app/components/songs/reading/useSongPlay.tsx#begin': 'YouTube or Spotify, in their own frame',
  'app/components/event/useStageRegia.ts': 'the regia player’s own play() asks (lib/regiaAudio)',
  // The same, through the stage manager's controls (and sync.play: its count asks, startAudioScheduler).
  'app/components/dashboard/StageMode.tsx#StageScreen': 'regia.play: the regia player asks',
  'app/components/dashboard/StageRegiaFull.tsx#StageRegiaFull': 'regia.play: the regia player asks',
  'app/components/dashboard/StageRegiaTransport.tsx#playForAll': 'regia.play and sync.play',
  'app/components/dashboard/StageRegiaTransport.tsx#RegiaTransport': 'regia.play: the regia player asks',
  // Through objects whose own play() asks.
  'app/components/songs/editor/TempoCard.tsx': 'the editor’s sound: playSong asks (lib/songSound)',
  'app/components/songs/track/useTrack.ts': 'the deck’s play() asks (lib/track/deck)',
  'lib/track/deck.ts': 'its own play(), which asks',
  'lib/practiceSession.ts#show': 'opts.play: the caller’s own Play (playTrack or playSong, both ask)',
};

const sources = (dir: string): string[] =>
  readdirSync(path.join(SRC, dir), { withFileTypes: true }).flatMap((d) => {
    const p = dir ? `${dir}/${d.name}` : d.name;
    if (d.isDirectory()) return d.name === '__tests__' ? [] : sources(p);
    return /\.tsx?$/.test(d.name) && !/\.(test|d)\.tsx?$/.test(d.name) ? [p] : [];
  });

const nameOf = (n: ts.Node): string | undefined => {
  if ((ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n)) && n.name) return n.name.getText();
  if ((ts.isArrowFunction(n) || ts.isFunctionExpression(n)) && ts.isVariableDeclaration(n.parent)) return n.parent.name.getText();
  return undefined;
};

/** Every sound in a file: where it is, and whether its own function asked earlier. */
function soundsIn(file: string) {
  const text = readFileSync(path.join(SRC, file), 'utf8');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const asks: number[] = [];
  const found: ts.CallExpression[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isCallExpression(n)) {
      const callee = n.expression;
      if (ts.isIdentifier(callee) && callee.text === 'playThroughSilentSwitch') asks.push(n.pos);
      if (ts.isPropertyAccessExpression(callee) ? METHODS.has(callee.name.text) : ts.isIdentifier(callee) && HELPERS.has(callee.text)) found.push(n);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return found.map((call) => {
    const names: string[] = [];
    let asked = false;
    for (let n: ts.Node = call; n.parent; n = n.parent) {
      if (!ts.isFunctionLike(n)) continue;
      // Up to the handler's own function, the first with a name: another handler's asking doesn't count.
      if (!names.length) asked ||= asks.some((at) => at >= n.pos && at < call.pos);
      const name = nameOf(n);
      if (name) names.unshift(name);
    }
    const line = sf.getLineAndCharacterOfPosition(call.getStart()).line + 1;
    return { at: `${file}:${line} ${call.expression.getText()}`, keys: [file, `${file}#${names.join('.')}`, `${file}#${names.at(-1)}`], asked };
  });
}

const SOUNDS = sources('').flatMap(soundsIn);

describe('every Play asks for the sound before it is heard', () => {
  it('finds the app’s sounds', () => {
    expect(SOUNDS.length).toBeGreaterThanOrEqual(15);
  });

  it('each one asks first, or says why not', () => {
    expect(SOUNDS.filter((s) => !s.asked && !s.keys.some((k) => k in ASKED_ELSEWHERE)).map((s) => `${s.at} (${s.keys[1]})`)).toEqual([]);
  });

  it('names nothing that is gone', () => {
    const used = new Set(SOUNDS.filter((s) => !s.asked).flatMap((s) => s.keys));
    expect(Object.keys(ASKED_ELSEWHERE).filter((k) => !used.has(k))).toEqual([]);
  });
});
