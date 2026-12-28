/** Dec 20 feedback 24, 147, 164, 226: long forms keep a draft on the device. */
import React, { useState } from 'react';
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, cleanup, fireEvent, screen, act } from '@testing-library/react';
import { clearFormDraft, formDraftKey, keepFormDraft, listFormDraftKeys, moveFormDraft, readFormDraft, useFormDraft, writeFormDraft } from '../formDraft';

afterEach(cleanup);
beforeEach(() => {
  localStorage.clear();
  vi.useRealTimers();
});

const Reply: React.FC<{ id: string; onSent?: () => void }> = ({ id }) => {
  const key = formDraftKey('quote-reply', 'u1', id);
  const [text, setText] = useState(() => readFormDraft<string>(key)?.value ?? '');
  const draft = useFormDraft(key, text, text !== '');
  return (
    <div>
      <textarea aria-label="Message" value={text} onChange={(e) => setText(e.target.value)} />
      <button
        type="button"
        onClick={() => {
          draft.clear();
        }}
      >
        Send
      </button>
    </div>
  );
};

describe('formDraft', () => {
  it('keys need every part', () => {
    expect(formDraftKey('chat', 'u1', 'c1')).toBe('chat:u1:c1');
    expect(formDraftKey('chat', 'u1', null)).toBeNull();
  });

  it('what I typed comes back after closing and reopening', async () => {
    vi.useFakeTimers();
    const first = render(<Reply id="q1" />);
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Yes, we can play until' } });
    act(() => vi.advanceTimersByTime(600));
    first.unmount();
    render(<Reply id="q1" />);
    expect(screen.getByLabelText('Message')).toHaveValue('Yes, we can play until');
    // Each quote has its own draft.
    cleanup();
    render(<Reply id="q2" />);
    expect(screen.getByLabelText('Message')).toHaveValue('');
  });

  it('a reload (page hidden) stores it at once, before the delay', () => {
    render(<Reply id="q1" />);
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Half typed' } });
    window.dispatchEvent(new Event('pagehide'));
    expect(readFormDraft<string>('quote-reply:u1:q1')?.value).toBe('Half typed');
  });

  it('after a send the draft is gone, also when the form then closes', () => {
    const view = render(<Reply id="q1" />);
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Sent text' } });
    window.dispatchEvent(new Event('pagehide'));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    view.unmount();
    expect(readFormDraft('quote-reply:u1:q1')).toBeNull();
  });

  it('lists drafts of one form and drops old ones', () => {
    writeFormDraft('chat:u1:a', 'x');
    writeFormDraft('chat:u1:b', 'y');
    writeFormDraft('quote-reply:u1:q', 'z');
    expect(listFormDraftKeys('chat').sort()).toEqual(['chat:u1:a', 'chat:u1:b']);
    clearFormDraft('chat:u1:a');
    expect(listFormDraftKeys('chat')).toEqual(['chat:u1:b']);
    localStorage.setItem('bw:form-draft:v1:old', JSON.stringify({ value: 1, savedAt: '2020-01-01T00:00:00Z' }));
    expect(readFormDraft('old')).toBeNull();
  });
});

describe('drafts of an object form (review fix)', () => {
  const Contract: React.FC = () => {
    const key = 'contract:u1:new';
    const [title, setTitle] = useState('');
    const value = { title, terms: 'x' }; // a fresh object every render
    const draft = useFormDraft(key, value, title !== '');
    return (
      <div>
        <input aria-label="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <button type="button" onClick={() => draft.clear()}>
          Saved
        </button>
      </div>
    );
  };

  it('after clear() the same content is not written back, by the timer nor on close', () => {
    vi.useFakeTimers();
    const view = render(<Contract />);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Performance agreement' } });
    act(() => vi.advanceTimersByTime(600));
    expect(readFormDraft('contract:u1:new')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Saved' }));
    act(() => vi.advanceTimersByTime(600));
    expect(readFormDraft('contract:u1:new')).toBeNull();
    view.unmount();
    expect(readFormDraft('contract:u1:new')).toBeNull();
  });
});

describe('the device can’t store the draft', () => {
  it('says so, keeps the text until the app closes, and never moves an older copy in its place', () => {
    writeFormDraft('chat:u1:c9', 'first');
    const full = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    try {
      expect(writeFormDraft('chat:u1:c9', 'first and second')).toBe(false);
      expect(() => keepFormDraft('chat:u1:c9', 'first and second')).toThrow('BW_DRAFT_NOT_STORED');
      expect(readFormDraft('chat:u1:c9')?.value).toBe('first and second');
      expect(moveFormDraft('chat:u1:c9', 'chat:u1:c10')).toBe(false);
    } finally {
      full.mockRestore();
    }
    expect(writeFormDraft('chat:u1:c9', 'third')).toBe(true);
    expect(readFormDraft('chat:u1:c9')?.value).toBe('third');
    clearFormDraft('chat:u1:c9');
    expect(readFormDraft('chat:u1:c9')).toBeNull();
  });

  it('a draft moved where an unstored one waited is the one read', () => {
    const full = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    writeFormDraft('contract:u1:c1:older', 'old');
    full.mockRestore();
    writeFormDraft('contract:u1:c1', 'new');
    expect(moveFormDraft('contract:u1:c1', 'contract:u1:c1:older')).toBe(true);
    expect(readFormDraft('contract:u1:c1:older')?.value).toBe('new');
    clearFormDraft('contract:u1:c1:older');
  });

  it('no key (the account is not known yet): not stored either', () => {
    expect(writeFormDraft(null, 'x')).toBe(false);
  });
});

describe('a change made and undone', () => {
  const Form: React.FC<{ open?: boolean }> = ({ open = true }) => {
    const [text, setText] = React.useState('As saved');
    useFormDraft('f:1', text, open && text !== 'As saved', undefined, open);
    return <input aria-label="Text" value={text} onChange={(e) => setText(e.target.value)} />;
  };
  const type = (value: string) => { fireEvent.change(screen.getByLabelText('Text'), { target: { value } }); act(() => vi.advanceTimersByTime(600)); };

  it('is not offered again later', () => {
    vi.useFakeTimers();
    const view = render(<Form />);
    type('Changed');
    expect(readFormDraft('f:1')?.value).toBe('Changed');
    type('As saved');
    expect(readFormDraft('f:1')).toBeNull();
    type('Changed again');
    view.unmount();
    expect(readFormDraft('f:1')?.value).toBe('Changed again');
  });
  it('a form that closes with something typed keeps it', () => {
    vi.useFakeTimers();
    const view = render(<Form />);
    type('Changed');
    view.rerender(<Form open={false} />);
    expect(readFormDraft('f:1')?.value).toBe('Changed');
  });
});

describe('a form saved before the draft was written (walk D9)', () => {
  it('the write still waiting does not bring the saved text back', () => {
    vi.useFakeTimers();
    render(<Reply id="q9" />);
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Paper boats' } });
    fireEvent.click(screen.getByText('Send'));
    act(() => vi.advanceTimersByTime(600));
    expect(readFormDraft('quote-reply:u1:q9')).toBeNull();
  });
});
