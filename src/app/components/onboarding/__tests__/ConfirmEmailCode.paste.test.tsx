/**
 * "Check your email", without the friction (owner, Dec 25): Open mail opens the inbox, Paste code
 * brings the code in with one tap, and the page is as it was left on the way back.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  verifyOtp: vi.fn(),
  read: vi.fn(),
  can: true,
  blocked: false,
  mail: null as unknown,
  openApp: vi.fn(),
}));
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { verifyOtp: mocks.verifyOtp, resend: vi.fn() } },
  getAuthCallbackUrl: () => 'https://app.example.com/auth/callback',
}));
vi.mock('@/lib/clipboardText', () => ({
  readClipboardText: mocks.read,
  canReadClipboard: () => mocks.can,
  clipboardBlocked: async () => mocks.blocked,
}));
vi.mock('@/lib/openMail', () => ({
  webmailFor: () => null,
  mailFor: async () => mocks.mail,
  openMailApp: mocks.openApp,
}));

import { ConfirmEmailCode } from '../ConfirmEmailCode';
import { loadPendingSignup } from '@/lib/pendingSignup';
import { setLocalePref } from '@/lib/i18n';

const EMAIL = 'alex@example.com';
const NONE = 'There’s no 6-digit code to paste. Copy it from the email and try again.';
const flush = async () => {
  await act(async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
  });
};
const page = async (over: Partial<React.ComponentProps<typeof ConfirmEmailCode>> = {}) => {
  const onVerified = vi.fn();
  const view = render(<ConfirmEmailCode email={EMAIL} from="sign-up" onBack={() => {}} onVerified={onVerified} {...over} />);
  await flush();
  return { ...view, onVerified };
};
const field = () => screen.getByLabelText('Confirmation code') as HTMLInputElement;
const paste = () => screen.getByRole('button', { name: 'Paste code' });
const openMail = () => screen.getByRole('button', { name: 'Open mail' });

beforeEach(() => {
  setLocalePref('en');
  sessionStorage.clear();
  localStorage.clear();
  mocks.verifyOtp.mockReset().mockResolvedValue({ data: { session: { access_token: 'a' } }, error: null });
  mocks.read.mockReset().mockResolvedValue('');
  mocks.openApp.mockReset().mockResolvedValue(true);
  mocks.can = true;
  mocks.blocked = false;
  mocks.mail = null;
});
afterEach(cleanup);

describe('Paste code', () => {
  it('takes the code out of the whole line copied from the email, and checks it at once', async () => {
    mocks.read.mockResolvedValue('Your BandWith code is 482913\n');
    const { onVerified } = await page();
    fireEvent.click(paste());
    await flush();
    expect(field().value).toBe('482913');
    expect(mocks.verifyOtp).toHaveBeenCalledWith({ email: EMAIL, token: '482913', type: 'email' });
    expect(onVerified).toHaveBeenCalledTimes(1);
  });

  it('never reads the clipboard on its own', async () => {
    await page();
    fireEvent.focus(field());
    document.dispatchEvent(new Event('visibilitychange'));
    await flush();
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it.each([['a phone number', '(917) 555-0142'], ['a date', '2026-12-25'], ['nothing', '']])(
    '%s on the clipboard: says so, and what was typed stays',
    async (_what, text) => {
      mocks.read.mockResolvedValue(text);
      await page();
      fireEvent.change(field(), { target: { value: '48' } });
      fireEvent.click(paste());
      await flush();
      expect(screen.getByRole('alert').textContent).toBe(NONE);
      expect(field().value).toBe('48');
      expect(field()).not.toHaveAttribute('aria-invalid');
      expect(mocks.verifyOtp).not.toHaveBeenCalled();
      // Typing goes on: the note has been read.
      fireEvent.change(field(), { target: { value: '482' } });
      expect(screen.queryByRole('alert')).toBeNull();
    },
  );

  it('a paste refused or canceled is not an error, and the field is ready to type', async () => {
    mocks.read.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    await page();
    fireEvent.click(paste());
    await flush();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(paste()).toBeEnabled();
    expect(document.activeElement).toBe(field());
  });

  it('not there where the clipboard can’t be read, or once the browser blocks it', async () => {
    mocks.can = false;
    await page();
    expect(screen.queryByRole('button', { name: 'Paste code' })).toBeNull();
    cleanup();
    mocks.can = true;
    await page();
    mocks.blocked = true;
    mocks.read.mockRejectedValue(new Error('no'));
    fireEvent.click(paste());
    await flush();
    expect(screen.queryByRole('button', { name: 'Paste code' })).toBeNull();
  });

  it('what is on the clipboard is never logged', async () => {
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => {}));
    mocks.read.mockResolvedValue('my secret 9175550142');
    await page();
    fireEvent.click(paste());
    await flush();
    for (const log of logs) {
      expect(JSON.stringify(log.mock.calls)).not.toContain('secret');
      log.mockRestore();
    }
  });

  it('pasted from the keyboard, a phone number is not cut into a code', async () => {
    await page();
    fireEvent.paste(field(), { clipboardData: { getData: () => '9175550142' } });
    await flush();
    expect(field().value).toBe('');
    expect(mocks.verifyOtp).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe(NONE);
  });
});

describe('Open mail', () => {
  it('is not there when nothing can be opened', async () => {
    await page();
    expect(screen.queryByRole('button', { name: 'Open mail' })).toBeNull();
  });

  it('one mail app: opens it at once', async () => {
    mocks.mail = { kind: 'apps', apps: [{ id: 'mail', name: 'Mail' }] };
    await page();
    fireEvent.click(openMail());
    await flush();
    expect(mocks.openApp).toHaveBeenCalledWith('mail');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('more than one: the person chooses', async () => {
    mocks.mail = { kind: 'apps', apps: [{ id: 'mail', name: 'Mail' }, { id: 'gmail', name: 'Gmail' }] };
    await page();
    fireEvent.click(openMail());
    await flush();
    expect(mocks.openApp).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Gmail' }));
    await flush();
    expect(mocks.openApp).toHaveBeenCalledWith('gmail');
  });

  it('an app that didn’t open says so', async () => {
    mocks.mail = { kind: 'apps', apps: [{ id: 'mail', name: 'Mail' }] };
    mocks.openApp.mockResolvedValue(false);
    await page();
    fireEvent.click(openMail());
    await flush();
    expect(screen.getByRole('alert').textContent).toBe('We couldn’t open your mail app. Open it yourself and copy the code.');
  });

  it('in a browser: the webmail in a new tab', async () => {
    mocks.mail = { kind: 'web', href: 'https://mail.example.com/' };
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await page();
    fireEvent.click(openMail());
    expect(open).toHaveBeenCalledWith('https://mail.example.com/', '_blank', 'noopener,noreferrer');
    open.mockRestore();
  });
});

describe('back from the mail app', () => {
  it('the field takes the focus again, the digits still in it', async () => {
    mocks.mail = { kind: 'apps', apps: [{ id: 'mail', name: 'Mail' }] };
    await page();
    fireEvent.change(field(), { target: { value: '482' } });
    openMail().focus();
    expect(document.activeElement).not.toBe(field());
    document.dispatchEvent(new Event('visibilitychange'));
    await flush();
    expect(document.activeElement).toBe(field());
    expect(field().value).toBe('482');
  });

  it('kept while the page is open (never a password), gone once it is left', async () => {
    const { unmount } = await page({ keep: { path: 'joiner', invite: 'token-1' } });
    fireEvent.change(field(), { target: { value: '482' } });
    expect(loadPendingSignup()).toMatchObject({ from: 'sign-up', path: 'joiner', invite: 'token-1', email: EMAIL, code: '482' });
    expect(JSON.stringify({ ...sessionStorage })).not.toMatch(/password/i);
    unmount();
    expect(loadPendingSignup()).toBeNull();
  });
});

// At 200% the button took the line: 41 of the code's 121 px were left in Italian.
it('with the phone’s text enlarged Paste code has a line of its own, the code the whole one', async () => {
  const line = () => field().closest<HTMLElement>('[data-bw-field-box]')!;
  await page();
  expect(line().style.gridTemplateColumns).toBe('minmax(0, 1fr) auto');
  expect(paste().className).toMatch(/(^| )row-start-2( |$)/);
  cleanup();
  document.body.classList.add('bw-large-text');
  try {
    await page();
    expect(line().style.gridTemplateColumns).toBe('repeat(1, minmax(0, 1fr))');
    expect(paste().className).toMatch(/(^| )row-start-4( |$)/);
  } finally {
    document.body.classList.remove('bw-large-text');
  }
});
