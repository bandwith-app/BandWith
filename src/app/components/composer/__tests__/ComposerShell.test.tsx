import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ComposerShell } from '../Composer';

describe('New gig, rehearsal and quote on wide screens', () => {
  it('the title, the way out and Save draft stay in view: only the columns scroll', () => {
    render(
      <ComposerShell kind="gig" title="New gig" closeLabel="Close" onClose={vi.fn()} onSaveDraft={vi.fn()} accent="#d5ff40">
        <p>The rows</p>
      </ComposerShell>,
    );
    const scroller = document.querySelector('[data-composer-scroll]')!;
    expect(scroller).toHaveTextContent('The rows');
    expect(scroller).not.toContainElement(screen.getByRole('heading', { name: 'New gig' }));
    expect(scroller).not.toContainElement(screen.getByRole('button', { name: 'Close' }));
    expect(scroller).not.toContainElement(screen.getByRole('button', { name: 'Save draft' }));
    expect(screen.getByRole('dialog').className).not.toContain('overflow-y-auto');
  });
});
