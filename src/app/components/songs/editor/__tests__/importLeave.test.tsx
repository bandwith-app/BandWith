// @vitest-environment jsdom
/** Walk L3: the Import sheet dropped pasted words on a touch outside or Back. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ImportSheet } from '../ImportSheet';

afterEach(cleanup);

const open = () => {
  const onClose = vi.fn();
  const onTake = vi.fn();
  render(<ImportSheet open what="all" onClose={onClose} title="Harbor" artist="" words="" chart={null} hasScore={false} hasRecording={false} timesFor={{ bpm: '', lyrics: '' }} onTake={onTake} />);
  return { onClose, onTake };
};
const paste = () => fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Harbor lanterns on the water\nCounting every passing train' } });
const close = () => fireEvent.click(screen.getAllByRole('button', { name: /^Close/ })[0]);

describe('closing Import with words pasted', () => {
  it('asks first, and can use them', async () => {
    const { onClose, onTake } = open();
    paste();
    close();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('These lyrics are not in the song yet')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Use these lyrics' }));
    expect(onTake.mock.calls[0][0].song.lyrics).toContain('Harbor lanterns');
  });

  it('closes without them when asked to', () => {
    const { onClose } = open();
    paste();
    close();
    fireEvent.click(screen.getByRole('button', { name: 'Close without them' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('with nothing typed it just closes', () => {
    const { onClose } = open();
    close();
    expect(onClose).toHaveBeenCalled();
  });
});
