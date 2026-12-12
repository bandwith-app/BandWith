// Buttons in the quiet band reminder open the app on a step
// (`/?go=invite|gig|setlist&band=<id>`, migration 230). The step waits until
// the user is signed in and the bands are loaded, then runs once.
import { beforeEach, describe, expect, it } from 'vitest';
import {
  EMAIL_ACTION_PARAMS,
  emailActionFromUrl,
  emailActionScreen,
  savePendingEmailAction,
  takePendingEmailAction,
} from '../emailAction';

const BAND = '3f2b8c1e-1d2a-4b5c-9e8f-0a1b2c3d4e5f';

describe('emailActionFromUrl', () => {
  it('reads a known step and a band uuid', () => {
    expect(emailActionFromUrl(`https://app.bandwith.fun/?go=setlist&band=${BAND.toUpperCase()}`)).toEqual({ step: 'setlist', bandId: BAND });
    expect(emailActionFromUrl('https://app.bandwith.fun/?go=gig')).toEqual({ step: 'gig', bandId: null });
  });
  it('ignores anything else', () => {
    expect(emailActionFromUrl('https://app.bandwith.fun/')).toBeNull();
    expect(emailActionFromUrl('https://app.bandwith.fun/?go=delete&band=' + BAND)).toBeNull();
    expect(emailActionFromUrl('https://app.bandwith.fun/?go=invite&band=nope')).toEqual({ step: 'invite', bandId: null });
    expect(emailActionFromUrl('not a url')).toBeNull();
  });
  it('the address bar loses both params', () => {
    expect(EMAIL_ACTION_PARAMS).toEqual(['go', 'band']);
  });
});

describe('pending step', () => {
  beforeEach(() => localStorage.clear());
  it('survives until taken, then runs once', () => {
    savePendingEmailAction({ step: 'invite', bandId: BAND }, 1_000);
    expect(takePendingEmailAction(2_000)).toEqual({ step: 'invite', bandId: BAND });
    expect(takePendingEmailAction(3_000)).toBeNull();
  });
  it('a step left over for more than a day is dropped', () => {
    savePendingEmailAction({ step: 'gig', bandId: null }, 0);
    expect(takePendingEmailAction(25 * 3600_000)).toBeNull();
  });
});

describe('emailActionScreen', () => {
  it('maps each step to the screen that opens it', () => {
    expect(emailActionScreen('invite')).toBe('bandMembers');
    expect(emailActionScreen('gig')).toBe('newGig');
    expect(emailActionScreen('setlist')).toBe('repertoire');
  });
});

describe('wiring', () => {
  it('App keeps the step from the link; AuthenticatedApp opens every screen it maps to', async () => {
    const NODE_FS = 'node:fs'; // kept out of the app's types (no @types/node in src)
    const { readFileSync } = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (p: string, enc: 'utf8') => string };
    const { process } = globalThis as unknown as { process: { cwd(): string } };
    const app = readFileSync(`${process.cwd()}/src/app/App.tsx`, 'utf8');
    const shell = readFileSync(`${process.cwd()}/src/app/AuthenticatedApp.tsx`, 'utf8');
    expect(app).toMatch(/savePendingEmailAction\(action\)/);
    expect(app).toMatch(/dropUrlParams\(EMAIL_ACTION_PARAMS\)/);
    expect(shell).toMatch(/takePendingEmailAction\(\)/);
    for (const step of ['invite', 'gig', 'setlist'] as const) {
      expect(shell).toContain(`d.screen === "${emailActionScreen(step)}"`);
    }
  });
});
