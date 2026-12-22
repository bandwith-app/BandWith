/**
 * Dec 20 feedback 98: the new residency keeps what was typed when "One
 * night" or Back closes it, and hands it to the gig wizard (its leave
 * question and its draft); a new form untouched hands nothing.
 */
import React, { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const createResidency = vi.fn();
vi.mock('@/lib/services/residency', () => ({ createResidency: (...a: unknown[]) => createResidency(...a) }));
let online = true;
vi.mock('@/lib/offline/useNetworkStatus', () => ({
  getIsNetworkOnline: () => online,
  isOfflineError: (e: { message?: string } | null) => /Failed to fetch/.test(e?.message || ''),
}));
// The pickers are sheets; plain inputs stand in for them here.
vi.mock('@/app/components/ui/DatePicker', () => ({
  DatePicker: ({ id, value, onChange }: { id?: string; value?: string; onChange: (v: string) => void }) => (
    <input data-testid={id} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock('@/app/components/ui/TimePicker', () => ({
  TimePicker: ({ id, value, onChange }: { id?: string; value?: string; onChange: (v: string) => void }) => (
    <input data-testid={id} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock('@/app/components/ui/VenueAutocomplete', () => ({
  VenueAutocomplete: ({ inputId, value, onChange }: { inputId?: string; value: string; onChange: (v: string) => void }) => (
    <input data-testid={inputId} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

import { ResidencyEntry } from '../ResidencyEntry';
import type { ResidencyFormValue } from '../ResidencyForm';

const members = [
  { user_id: 'u-ada', name: 'Ada Admin', initials: 'AA', instrument: 'Vocals', role: 'admin' },
  { user_id: 'u-marta', name: 'Marta Keys', initials: 'MK', instrument: 'Keys', role: 'member' },
  { user_id: 'u-leo', name: 'Leo Drums', initials: 'LD', instrument: 'Drums', role: 'member' },
];

// The gig wizard holds what is typed (and keeps it in its draft).
const Wizard: React.FC<{ onChange: (v: ResidencyFormValue | null) => void }> = ({ onChange }) => {
  const [value, setValue] = useState<ResidencyFormValue | null>(null);
  return (
    <ResidencyEntry
      bandId="b1"
      members={members}
      onCreated={() => {}}
      initial={value}
      onChange={(v) => {
        setValue(v);
        onChange(v);
      }}
    />
  );
};

const nightFee = () => screen.getByLabelText('The venue pays per night') as HTMLInputElement;

describe('ResidencyEntry keeps what was typed', () => {
  it('"One night" and back: venue, days and fee are still there; the wizard hears of them', async () => {
    const onChange = vi.fn();
    render(<Wizard onChange={onChange} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Residency' }));
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(null));
    fireEvent.change(screen.getByTestId('residency-venue'), { target: { value: 'Blue Lantern' } });
    fireEvent.click(screen.getByRole('button', { name: /Fri/ }));
    fireEvent.change(nightFee(), { target: { value: '600' } });
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ venue: 'Blue Lantern', weekdays: [5], nightFee: '600' })));
    fireEvent.click(screen.getByRole('radio', { name: 'One night' }));
    await waitFor(() => expect(screen.queryByTestId('residency-layer')).toBeNull());
    fireEvent.click(screen.getByRole('radio', { name: 'Residency' }));
    expect((screen.getByTestId('residency-venue') as HTMLInputElement).value).toBe('Blue Lantern');
    expect(nightFee().value).toBe('600');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(screen.queryByTestId('residency-layer')).toBeNull());
    fireEvent.click(screen.getByRole('radio', { name: 'Residency' }));
    expect((screen.getByTestId('residency-venue') as HTMLInputElement).value).toBe('Blue Lantern');
  });

  it('on its own (no wizard holding it) it keeps what was typed too', async () => {
    render(<ResidencyEntry bandId="b1" members={members} onCreated={() => {}} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Residency' }));
    fireEvent.change(screen.getByTestId('residency-venue'), { target: { value: 'Blue Lantern' } });
    fireEvent.click(screen.getByRole('radio', { name: 'One night' }));
    await waitFor(() => expect(screen.queryByTestId('residency-layer')).toBeNull());
    fireEvent.click(screen.getByRole('radio', { name: 'Residency' }));
    expect((screen.getByTestId('residency-venue') as HTMLInputElement).value).toBe('Blue Lantern');
  });

  it('opens with what the wizard kept (a draft)', () => {
    render(
      <ResidencyEntry
        bandId="b1"
        members={members}
        onCreated={() => {}}
        initial={{ venue: 'Blue Lantern', venueAddress: null, venueCity: null, weekdays: [5], startTime: '21:00', endTime: '', from: '2026-12-19', untilMode: 'count', until: '', count: '6', selected: ['u-ada'], fees: {}, nightFee: '600' }}
      />,
    );
    fireEvent.click(screen.getByRole('radio', { name: 'Residency' }));
    expect((screen.getByTestId('residency-venue') as HTMLInputElement).value).toBe('Blue Lantern');
    expect(nightFee().value).toBe('600');
  });
});
