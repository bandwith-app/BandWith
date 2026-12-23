// Text typed for a chat that was gone before it could be sent: shown with Copy,
// over whatever is open, and off the phone only with Done.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { listChatOutbox, putChatOutbox } from '@/lib/chatOutbox';
import { UnsentTextSheet } from '../UnsentTextSheet';

const item = { chatId: 'gig', clientId: 'r1', body: 'I can bring the amp', createdAt: '2026-12-22T10:00:00.000Z', refused: '' };
const tell = (why = 'deleted') =>
  act(() => { window.dispatchEvent(new CustomEvent('bw:unsent-text', { detail: { userId: 'me', items: [{ clientId: 'r1', body: item.body, why }] } })); });
const writeText = vi.fn();

beforeEach(async () => {
  localStorage.clear();
  writeText.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  await putChatOutbox('me', item);
});
afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.bwKeepAwake;
});

it('says why, copies the text, and Done takes it off the phone', async () => {
  render(<UnsentTextSheet userId="me" />);
  tell();
  const sheet = await screen.findByRole('dialog', { name: 'Message not sent' });
  expect(sheet.textContent).toContain('Not sent: this event was deleted, and its chat with it.');
  expect(sheet.textContent).toContain('I can bring the amp');
  fireEvent.click(screen.getByRole('button', { name: 'Copy the message: I can bring the amp' }));
  await screen.findByRole('button', { name: 'Copied' });
  expect(writeText).toHaveBeenCalledWith('I can bring the amp');
  expect(await listChatOutbox('me')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  await waitFor(async () => expect(await listChatOutbox('me')).toEqual([]));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

it('closed without Done: not shown again now, still on the phone', async () => {
  render(<UnsentTextSheet userId="me" />);
  tell('event');
  const sheet = await screen.findByRole('dialog');
  expect(sheet.textContent).toContain('Not sent: this event was deleted or you can’t see it anymore, and its chat went with it.');
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  tell();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(await listChatOutbox('me')).toHaveLength(1);
});

it('playing Live: it waits for the end', async () => {
  document.documentElement.dataset.bwKeepAwake = '1';
  render(<UnsentTextSheet userId="me" />);
  tell();
  expect(screen.queryByRole('dialog')).toBeNull();
  delete document.documentElement.dataset.bwKeepAwake;
  await screen.findByRole('dialog', { name: 'Message not sent' });
});

it('no clipboard: says to select it', async () => {
  writeText.mockRejectedValue(new Error('no'));
  render(<UnsentTextSheet userId="me" />);
  tell();
  fireEvent.click(await screen.findByRole('button', { name: 'Copy the message: I can bring the amp' }));
  expect(await screen.findByText('Couldn’t copy. Select the text and copy it yourself.')).toBeTruthy();
});
