/**
 * On the Duo as a laptop a list of options fills the Deck and its scrim covered only the Deck: a tap on the
 * upright half, to leave the options, pressed the page there instead. The scrim takes that tap and closes.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { BwSheet } from '../Screen';
import { ActionSheet } from '../Sheets';

const FS = 'node:fs';
const css = async () => (await import(/* @vite-ignore */ FS)).readFileSync('src/styles/index.css', 'utf8') as string;
const scrimOf = () => screen.getByRole('dialog').previousElementSibling as HTMLElement;

describe('a tap outside a list of options', () => {
  afterEach(cleanup);

  it('its scrim is the whole screen in every pose, and closes it', async () => {
    const close = vi.fn();
    render(<ActionSheet open onClose={close} title="Options" actions={[{ key: 'a', label: 'Rename', onSelect: () => undefined }]} />);
    expect(scrimOf().className).toContain('bw-scrim-whole');
    fireEvent.click(scrimOf());
    expect(close).toHaveBeenCalledOnce();
    const rule = (await css()).match(/\[data-bw-posture="tabletop"\][^{}]*\.bw-scrim-whole[^{}]*\{([^}]*)\}/);
    expect(rule?.[1]).toMatch(/top:\s*0 !important/);
  });

  it('a form keeps the upright half free: a tap there is not a way to lose it', () => {
    render(<BwSheet open onClose={() => undefined} title="Fee">x</BwSheet>);
    expect(scrimOf().className).not.toContain('bw-scrim-whole');
  });
});
