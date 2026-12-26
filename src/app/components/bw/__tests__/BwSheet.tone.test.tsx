import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';

/** A sheet is as light or dark as the page it opens from. Only Live, and what is always black, opens a black one. */

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { useBeOnStage } from '@/lib/onStage';
import { BwSheet } from '../Screen';
import { FormSheet, OptionsSheet } from '../Sheets';
import { PillField } from '../Form';

afterEach(() => {
  cleanup();
  document.documentElement.classList.remove('dark');
});

const Stage: React.FC = () => {
  useBeOnStage();
  return null;
};
const classes = () => screen.getByRole('dialog').className.split(/\s+/);
const page = () => {
  expect(classes()).toEqual(expect.arrayContaining(['bg-background', 'bw-sheet-page']));
  expect(classes()).not.toEqual(expect.arrayContaining(['bg-sheet']));
  expect(classes()).not.toEqual(expect.arrayContaining(['dark']));
};
/** `dark` on the sheet itself: what is inside takes the dark theme's colors by itself. */
const black = () => {
  expect(classes()).toEqual(expect.arrayContaining(['bg-sheet', 'dark']));
  expect(classes()).not.toEqual(expect.arrayContaining(['bw-sheet-page']));
};
const plain = <BwSheet open onClose={() => {}} title="Lineup"><p>five in</p></BwSheet>;

describe('a sheet takes the look of where it opens', () => {
  it('follows the page when nobody says a tone: the sheet, the options, a form', () => {
    render(plain);
    page();
    cleanup();
    render(<OptionsSheet open onClose={() => {}} actions={[{ key: 'a', label: 'Share', onSelect: () => {} }, { key: 'd', label: 'Delete', danger: true, onSelect: () => {} }]} />);
    page();
    expect(screen.getByRole('dialog').outerHTML).not.toMatch(/sheet-foreground/);
    cleanup();
    render(<FormSheet open onClose={() => {}} title="Fee" primary={{ label: 'Save', onClick: () => {} }}><PillField label="Fee" /></FormSheet>);
    page();
  });

  it('is black while Live is on', () => {
    render(<><Stage />{plain}</>);
    black();
  });

  it('is black from a part of the page that is always dark, not from the dark theme', () => {
    render(<div className="dark">{plain}</div>);
    black();
    cleanup();
    document.documentElement.classList.add('dark');
    render(plain);
    page();
  });

  it('is black when it says so', () => {
    render(<BwSheet open onClose={() => {}} title="Live" tone="dark">x</BwSheet>);
    black();
  });
});

describe('no sheet in the app is black by itself', () => {
  const ROOT = path.resolve(__dirname, '../../../');
  const files = (fs.readdirSync(ROOT, { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx') && !f.includes('__tests__'));
  const src = Object.fromEntries(files.map((f) => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')]));
  /** Only Live asks for black. */
  const LIVE = /^components\/dashboard\/(Stage|countIn)/;
  /** On their way in another branch (Dec 26): take them out when they are here. */
  const LATER = new Set(['components/chat/DeleteChatSheet.tsx', 'components/chat/NewChatModal.tsx', 'views/BandMembersView.tsx']);

  it('tone="dark" only in Live', () => {
    const said = files.filter((f) => /<(BwSheet|ActionSheet|OptionsSheet|FormSheet)\b(?:(?!<)[\s\S])*?\btone="dark"/.test(src[f]) && !LIVE.test(f));
    expect(said).toEqual([]);
  });

  it('no sheet drawn by hand is black', () => {
    const own = files.filter((f) => /^[^\n]*\bbw-(?:rail-sheet|sheet-card)\b[^\n]*\bbg-sheet\b/m.test(src[f]) && !LIVE.test(f) && !LATER.has(f));
    expect(own).toEqual([]);
  });

  it('nothing in a sheet turns dark on its own', () => {
    const inside = files.filter((f) => !LIVE.test(f) && !LATER.has(f) && /<(BwSheet|ActionSheet|OptionsSheet|FormSheet)\b/.test(src[f]) && /className="dark /.test(src[f]));
    expect(inside).toEqual([]);
  });
});
