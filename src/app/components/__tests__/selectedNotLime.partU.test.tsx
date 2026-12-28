import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';
import { Selector } from '../bw/Form';
import { ChoicePill } from '../onboarding/OnboardingChrome';
import { Toggle } from '../bw/Toggle';
import { DotCheckbox } from '../ui/DotCheckbox';
import { StepPad } from '../bw/Blocks';

/**
 * Part U · U1.4: "selected" is the inverse surface (black on light, white on
 * dark sheets) with a check, never lime. Lime stays for the one primary
 * action and "your turn".
 */
afterEach(cleanup);

const LIME = /\bbg-accent\b(?!-)|\bbg-primary\b|wizard-accent|text-\[var\(--accent\)\]/;

describe('shared selection controls', () => {
  it('Selector: selected is inverse with a check', () => {
    render(<Selector selected onClick={() => {}}>Bass</Selector>);
    const b = screen.getByRole('button', { name: 'Bass' });
    expect(b.className).toMatch(/bg-surface-inverse/);
    expect(b.querySelector('svg')).toBeTruthy();
  });

  it('ChoicePill: tone="accent" no longer paints the selected pill lime', () => {
    render(<ChoicePill selected tone="accent" onClick={() => {}}>Gigs</ChoicePill>);
    const b = screen.getByRole('button', { name: 'Gigs' });
    expect(b.className).not.toMatch(LIME);
    expect(b.className).toMatch(/bg-surface-inverse/);
    expect(b.querySelector('svg')).toBeTruthy();
  });

  it('Toggle: on is inverse, not lime', () => {
    render(<Toggle checked aria-label="Reminders" />);
    const s = screen.getByRole('switch', { name: 'Reminders' });
    expect(s.className).not.toMatch(LIME);
    expect(s.className).toMatch(/bg-surface-inverse/);
  });

  it('DotCheckbox: checked defaults to the inverse surface', () => {
    const { container } = render(<DotCheckbox checked label="Done" onClick={() => {}} />);
    const html = container.innerHTML;
    expect(html).not.toMatch(/wizard-accent/);
    expect(html).toMatch(/surface-inverse/);
  });
});

/**
 * Selected states inside screens (rows, chips, pills, segmented controls).
 * Each entry is a selected-state class string the screen must no longer use.
 */
const SOURCES = import.meta.glob(['/src/app/**/*.tsx', '!/src/**/__tests__/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;
const gone: [string, string][] = [
  // The six files shared with v2-fixes (hub OK 29 Nov).
  ['app/components/notifications/EventRSVPSheet.tsx', "on ? 'bg-accent text-accent-foreground'"],
  ['app/components/onboarding/DuoAuthLayout.tsx', "'current' ? 'bg-accent'"],
  ['app/components/dashboard/CreateEventModal.tsx', 'activeColor="var(--wizard-accent)"'],
  ['app/components/ui/SongPicker.tsx', "bg-accent text-accent-foreground"],
  ['app/views/SetlistManagerView.tsx', "'bg-accent text-accent-foreground'"],
  ['app/components/layout/SwitchBandPopup.tsx', "isActive ? 'bg-accent"],
  ['app/components/songs/ChordEditor.tsx', 'bg-accent text-accent-foreground'],
  ['app/components/ui/DatePicker.tsx', "selected ? 'bg-accent"],
  ['app/components/gear/KitSheets.tsx', "on ? 'bg-accent"],
  ['app/components/event/GigKitSection.tsx', "on ? 'bg-accent"],
  ['app/components/event/FeePayoutsContent.tsx', "paid ? 'bg-accent"],
  ['app/components/event/rider/StagePlotView.tsx', "selectedItem.lead ? 'bg-accent"],
  ['app/components/event/rider/RiderStage.tsx', "agreed ? 'bg-accent'"],
  ['app/components/rehearsal/RehearsalPollModal.tsx', "? 'bg-accent-rehearsal text-accent-rehearsal-foreground'\n                      : 'text-muted-foreground"],
  ['app/components/quotes/QuoteCreationWizard.tsx', "'bg-[var(--wizard-accent)] text-[var(--wizard-accent-fg)]'\n          : 'bg-surface-inverse"],
];

describe('selected states in screens are not lime', () => {
  for (const [file, pattern] of gone) {
    it(`${file}`, () => {
      const src = SOURCES[`/src/${file}`];
      expect(src, file).toBeTypeOf('string');
      expect(src.includes(pattern), `${file} still has ${JSON.stringify(pattern)}`).toBe(false);
    });
  }
});

describe('poll pads', () => {
  it('StepPad: selected is the inverse surface with a check, not lime', () => {
    render(<StepPad day="SAT" date={6} selected onClick={() => {}} />);
    const b = screen.getByRole('button', { pressed: true });
    expect(b.getAttribute('style') ?? '').not.toMatch(/--accent\)/);
    expect(b.getAttribute('style') ?? '').toMatch(/--surface-inverse/);
    expect(b.querySelector('svg')).toBeTruthy();
  });

  it('StepPad: two 12-hour times go on two lines inside the pad, never over its edge (walk B4)', () => {
    render(<StepPad day="SAT" date={6} time="6:30 PM–9:30 PM" selected onClick={() => {}} />);
    const time = screen.getByLabelText('6:30 PM–9:30 PM');
    expect(time.className).toContain('flex-wrap');
    expect(time.className).not.toContain('whitespace-nowrap');
    // Each time stays in one piece, the dash with the first.
    expect([...time.children].map((c) => c.textContent)).toEqual(['6:30 PM–', '9:30 PM']);
    for (const part of time.children) expect(part.className).toContain('whitespace-nowrap');
  });

  it('StepPad and the tick box take the colors of the page they are on, never white of their own', () => {
    // Dec 26: made for the black sheets, they were white on the light ones.
    const { container } = render(
      <>
        <StepPad day="SAT" date={6} onClick={() => {}} />
        <DotCheckbox checked />
        <DotCheckbox checked={false} />
        <DotCheckbox checked disabled />
      </>,
    );
    expect(container.innerHTML).not.toMatch(/#fff|rgba?\(/i);
  });
});
