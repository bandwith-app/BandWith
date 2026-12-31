import React, { useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, within, act } from '@testing-library/react';

/**
 * Part U (U1.7): the shared pieces every screen is rebuilt on.
 * One sheet family on BwSheet (action / Options, form with a sticky
 * footer, confirm in place of window.confirm, full screen), one wizard
 * frame, one view switcher, one empty state with the screen's action.
 */
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { OptionsSheet, OptionsButton, FormSheet, useConfirm, FullScreenSheet } from '../Sheets';
import { WizardHeader, WizardFooter } from '../Wizard';
import { SegmentedTabs } from '../SegmentedTabs';
import { ScreenHeader } from '../Screen';
import { EmptyState, SkeletonRows } from '@/app/components/ui/EmptyState';

afterEach(cleanup);

describe('Options sheet', () => {
  const Harness: React.FC<{ onEdit: () => void; onDelete: () => void }> = ({ onEdit, onDelete }) => {
    const [open, setOpen] = useState(false);
    return (
      <>
        <OptionsButton onClick={() => setOpen(true)} />
        <OptionsSheet
          open={open}
          onClose={() => setOpen(false)}
          overline="Harbor Lights"
          actions={[
            { key: 'delete', label: 'Delete gig', hint: 'You can undo for 10 seconds', danger: true, onSelect: onDelete },
            { key: 'edit', label: 'Edit', onSelect: onEdit },
            { key: 'dup', label: 'Duplicate', onSelect: () => {} },
          ]}
        />
      </>
    );
  };

  it('opens from a 44 px "Options" button, lists safe actions first and the dangerous one last, in red', async () => {
    render(<Harness onEdit={vi.fn()} onDelete={vi.fn()} />);
    const button = screen.getByRole('button', { name: 'Options' });
    expect(button.className).toMatch(/\bw-11\b/);
    expect(button.className).toMatch(/\bh-11\b/);
    fireEvent.click(button);
    const sheet = await screen.findByRole('dialog', { name: 'Options' });
    const labels = within(sheet)
      .getAllByRole('button')
      .map((b) => b.getAttribute('data-action'))
      .filter(Boolean);
    expect(labels).toEqual(['edit', 'dup', 'delete']);
    const del = within(sheet).getByRole('button', { name: /delete gig/i });
    expect(del.className).toMatch(/text-destructive/);
    expect(within(sheet).getByText('You can undo for 10 seconds')).toBeTruthy();
  });

  it('an action closes the sheet and then runs', async () => {
    const onEdit = vi.fn();
    render(<Harness onEdit={onEdit} onDelete={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    const sheet = await screen.findByRole('dialog', { name: 'Options' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Edit' }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Options' })).toBeNull());
  });
});

describe('Form sheet', () => {
  it('keeps the primary action in the pinned footer, outside the scrolling fields', () => {
    const onSave = vi.fn();
    render(
      <FormSheet open onClose={() => {}} title="Add transaction" primary={{ label: 'Save', onClick: onSave }}>
        <input aria-label="Amount" />
      </FormSheet>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Add transaction' });
    const save = within(dialog).getByRole('button', { name: 'Save' });
    const field = within(dialog).getByLabelText('Amount');
    // The fields' scroller does not contain the primary action.
    const scroller = field.closest('.overflow-y-auto');
    expect(scroller).toBeTruthy();
    expect(scroller!.contains(save)).toBe(false);
    fireEvent.click(save);
    expect(onSave).toHaveBeenCalled();
  });
});

describe('useConfirm', () => {
  const Harness: React.FC<{ onResult: (ok: boolean) => void }> = ({ onResult }) => {
    const [node, confirm] = useConfirm();
    return (
      <>
        <button type="button" onClick={async () => onResult(await confirm({ title: 'Remove this file?', confirmLabel: 'Remove', destructive: true }))}>
          Remove file
        </button>
        {node}
      </>
    );
  };

  it('resolves true on the confirm button, false on Cancel', async () => {
    const onResult = vi.fn();
    render(<Harness onResult={onResult} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove file' }));
    let dialog = await screen.findByRole('dialog', { name: 'Remove this file?' });
    await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Remove' })));
    expect(onResult).toHaveBeenLastCalledWith(true);

    fireEvent.click(screen.getByRole('button', { name: 'Remove file' }));
    dialog = await screen.findByRole('dialog', { name: 'Remove this file?' });
    const cancels = within(dialog).getAllByRole('button', { name: 'Cancel' });
    await act(async () => fireEvent.click(cancels[cancels.length - 1]));
    expect(onResult).toHaveBeenLastCalledWith(false);
  });
});

describe('Full-screen sheet', () => {
  it('shows the whole title, a Close button and the pinned footer', () => {
    const onClose = vi.fn();
    render(
      <FullScreenSheet open onClose={onClose} title="A very long composer title that must not be cut" footer={<button type="button">Send</button>}>
        <p>Body</p>
      </FullScreenSheet>,
    );
    const dialog = screen.getByRole('dialog', { name: 'A very long composer title that must not be cut' });
    expect(within(dialog).getByRole('heading').className).not.toMatch(/\btruncate\b/);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
    expect(within(dialog).getByRole('button', { name: 'Send' })).toBeTruthy();
  });
});

describe('Wizard frame', () => {
  it('X in the header, title in full, progress read out', () => {
    const onClose = vi.fn();
    render(<WizardHeader title="New rehearsal with the whole band" step={1} total={3} stepNames={['When', 'Who', 'Songs']} onClose={onClose} />);
    const title = screen.getByRole('heading', { name: 'New rehearsal with the whole band' });
    expect(title.className).not.toMatch(/\btruncate\b/);
    const bar = screen.getByRole('progressbar');
    expect(bar.getAttribute('aria-valuenow')).toBe('2');
    expect(bar.getAttribute('aria-valuetext')).toBe('Step 2 of 3: Who');
    // No Back in the header: the footer has it.
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('footer: no Back on the first step; Back + Next after it; the last step names its action', () => {
    const { rerender } = render(<WizardFooter onNext={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Next' })).toBeTruthy();
    const onBack = vi.fn();
    rerender(<WizardFooter onBack={onBack} onNext={() => {}} last nextLabel="Create gig" canNext={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalled();
    expect((screen.getByRole('button', { name: 'Create gig' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('Segmented tabs', () => {
  const Harness = () => {
    const [v, setV] = useState<'songs' | 'setlists' | 'suggest'>('songs');
    return (
      <SegmentedTabs
        label="Repertoire views"
        value={v}
        onChange={setV}
        tabs={[
          { value: 'songs', label: 'Songs' },
          { value: 'setlists', label: 'Setlists' },
          { value: 'suggest', label: 'Suggest', count: 2 },
        ]}
      />
    );
  };

  it('selected = inverse surface + a check, never lime; 44 px tall', () => {
    render(<Harness />);
    const songs = screen.getByRole('tab', { name: /songs/i });
    expect(songs.getAttribute('aria-selected')).toBe('true');
    expect(songs.className).toMatch(/bg-surface-inverse/);
    expect(songs.className).not.toMatch(/bg-accent\b/);
    expect(songs.querySelector('svg')).toBeTruthy();
    expect(songs.className).toMatch(/min-h-11/);
    expect(screen.getByRole('tab', { name: /suggest/i }).textContent).toMatch(/2/);
  });

  it('arrow keys move the selection (WAI-ARIA tabs)', () => {
    render(<Harness />);
    const songs = screen.getByRole('tab', { name: /songs/i });
    fireEvent.keyDown(songs, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: /setlists/i }).getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(screen.getByRole('tab', { name: /setlists/i }), { key: 'End' });
    expect(screen.getByRole('tab', { name: /suggest/i }).getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(screen.getByRole('tab', { name: /suggest/i }), { key: 'ArrowRight' });
    expect(songs.getAttribute('aria-selected')).toBe('true');
  });
});

describe('Context line', () => {
  it('sits under the screen title', () => {
    render(<ScreenHeader title="Repertoire" context="85 songs · 72 ready" contextTone="turn" />);
    const title = screen.getByRole('heading', { name: 'Repertoire' });
    // Each fact is a piece of its own (it breaks between two); read as one line.
    const line = screen.getByText('72 ready').closest('p')!;
    expect(line.textContent!.replace(/\u200b/g, '')).toBe('85 songs · 72 ready');
    expect(title.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('Empty state', () => {
  it('says what goes here; the ways on are quiet, the main button is the page’s', () => {
    const onImport = vi.fn();
    render(<EmptyState title="No songs yet" actions={[{ label: 'Import a list', onClick: onImport }]}>Add the songs you play.</EmptyState>);
    expect(screen.getByRole('heading', { name: 'No songs yet' })).toBeTruthy();
    expect(screen.getByText('Add the songs you play.')).toBeTruthy();
    const way = screen.getByRole('button', { name: 'Import a list' });
    expect(way.getAttribute('data-variant')).toBe('outline');
    fireEvent.click(way);
    expect(onImport).toHaveBeenCalled();
  });

  it('skeleton rows are one busy status with the rows hidden from readers', () => {
    render(<SkeletonRows count={3} label="Loading songs" />);
    const status = screen.getByRole('status', { name: 'Loading songs' });
    expect(status.getAttribute('aria-busy')).toBe('true');
    expect(status.children).toHaveLength(3);
  });

  it('skeleton rows take the shape of the real ones: one card, a card each, or none', () => {
    const { rerender } = render(<SkeletonRows count={2} />);
    const status = () => screen.getByRole('status');
    expect(status().className).toContain('bg-card');
    rerender(<SkeletonRows count={2} look="cards" lead="circle" />);
    expect(status().className).not.toContain('bg-card');
    expect([...status().children].every((r) => r.className.includes('bg-card') && r.firstElementChild!.className.includes('w-11'))).toBe(true);
    rerender(<SkeletonRows count={2} look="plain" />);
    expect(status().outerHTML).not.toContain('bg-card');
  });
});
