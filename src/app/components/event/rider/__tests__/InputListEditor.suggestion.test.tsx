/**
 * Partner feedback 12-02 (#6): a new channel came with "SM58" typed in
 * MIC / DI, to delete by hand each time. Now the field stays empty and
 * "SM58" is a placeholder with an accept button on the right; only that tap
 * (or typing) makes it the value.
 *
 * Why it escaped: the editor tests only checked lists built from the lineup,
 * never what "Add channel" put in the fields.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { InputListEditor } from '../InputListEditor';
import { SuggestInput } from '@/app/components/bw/SuggestInput';
import type { InputChannel } from '@/lib/stagePlot';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const renderEditor = (onSave = vi.fn().mockResolvedValue(true)) => {
  render(<InputListEditor eventTitle="Rooftop" inputs={[]} people={['Leo']} fromLineup={() => ({ inputs: [], details: {} })} onCancel={vi.fn()} onSave={onSave} />);
  return { onSave };
};
const micField = () => screen.getByText('MIC / DI').closest('label')!.querySelector('input') as HTMLInputElement;

describe('MIC / DI: a suggestion, never a pre-filled value', () => {
  it('a new channel has an empty MIC / DI field with SM58 as placeholder and an accept button', () => {
    renderEditor();
    fireEvent.click(screen.getByRole('button', { name: /ADD CHANNEL/ }));
    const input = micField();
    expect(input.value).toBe('');
    expect(input.placeholder).toBe('SM58');
    expect(screen.getByRole('button', { name: 'Use SM58' })).toBeTruthy();
  });

  it('typing replaces nothing: the typed mic is the value, the accept button goes', () => {
    renderEditor();
    fireEvent.click(screen.getByRole('button', { name: /ADD CHANNEL/ }));
    fireEvent.change(micField(), { target: { value: 'e906' } });
    expect(micField().value).toBe('e906');
    expect(screen.queryByRole('button', { name: 'Use SM58' })).toBeNull();
  });

  it('only the accept button makes SM58 the value', async () => {
    const { onSave } = renderEditor();
    fireEvent.click(screen.getByRole('button', { name: /ADD CHANNEL/ }));
    fireEvent.change(screen.getByText('SOURCE').closest('label')!.querySelector('input')!, { target: { value: 'Lead vox' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use SM58' }));
    expect(micField().value).toBe('SM58');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^SAVE/ }));
    });
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect((onSave.mock.calls[0][0] as InputChannel[])[0]).toMatchObject({ source: 'Lead vox', mic: 'SM58' });
  });

  it('a channel saved without accepting keeps its mic empty', async () => {
    const { onSave } = renderEditor();
    fireEvent.click(screen.getByRole('button', { name: /ADD CHANNEL/ }));
    fireEvent.change(screen.getByText('SOURCE').closest('label')!.querySelector('input')!, { target: { value: 'Talkback' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^SAVE/ }));
    });
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect((onSave.mock.calls[0][0] as InputChannel[])[0]).toMatchObject({ source: 'Talkback', mic: '' });
  });

  it('DI then back to MIC leaves the field empty (not SM58 again)', () => {
    renderEditor();
    fireEvent.click(screen.getByRole('button', { name: /ADD CHANNEL/ }));
    const toggles = within(screen.getByText('MIC / DI').closest('li')!);
    fireEvent.click(toggles.getByRole('button', { name: 'DI', pressed: false }));
    expect(micField().value).toBe('DI');
    fireEvent.click(toggles.getByRole('button', { name: 'MIC', pressed: false }));
    expect(micField().value).toBe('');
    expect(micField().placeholder).toBe('SM58');
  });
});

describe('SuggestInput', () => {
  const Harness = ({ initial = '' }: { initial?: string }) => {
    const [v, setV] = React.useState(initial);
    return <SuggestInput aria-label="Mic" value={v} onValueChange={setV} suggestion="SM58" />;
  };
  it('the accept button sits inside the field, on the right, and only while it is empty', () => {
    render(<Harness />);
    const accept = screen.getByTestId('suggestion-accept');
    expect(accept.className).toMatch(/absolute right-/);
    fireEvent.click(accept);
    expect((screen.getByLabelText('Mic') as HTMLInputElement).value).toBe('SM58');
    expect(screen.queryByTestId('suggestion-accept')).toBeNull();
  });
  it('a value already there is left alone (no button)', () => {
    render(<Harness initial="Beta 58" />);
    expect(screen.queryByTestId('suggestion-accept')).toBeNull();
  });
});
