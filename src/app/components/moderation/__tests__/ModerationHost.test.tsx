// Report and block (App Store guideline 1.2, migration 314).
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => ({ supabase: { rpc } }));

import { ModerationHost } from '../ModerationHost';
import { emitNavigate } from '@/app/nav/useNav';
import { openBlock, openReport } from '@/lib/moderation';

const jonah = { id: 'u1', name: 'Jonah P.' };
const message = { kind: 'message' as const, id: 'm1', person: jonah };
const reports = () => rpc.mock.calls.filter(([fn]) => fn === 'bw_report_content').map(([, args]) => args);

beforeEach(() => {
  localStorage.clear();
  rpc.mockReset().mockImplementation(async (fn: string, args: { p_block?: boolean }) =>
    fn === 'bw_report_content' ? { data: { id: 'r', blocked: !!args.p_block }, error: null } : { data: null, error: null });
});
afterEach(cleanup);

it('a tap beside the shade (the nav of a tablet) closes the sheet and does nothing else', async () => {
  render(<ModerationHost userId="me" />);
  for (const [open, role] of [[() => openReport(message), 'dialog'], [() => openBlock(jonah), 'alertdialog']] as const) {
    expect(document.querySelector('[data-bar-guard]')).toBeNull();
    act(open);
    const sheet = await screen.findByRole(role);
    const guard = document.querySelector<HTMLElement>('[data-bar-guard]')!;
    expect(Number(guard.style.zIndex)).toBeGreaterThan(150); // above a person's card and the docked nav
    expect(guard.className).not.toMatch(/(^| )inset-0( |$)/);
    fireEvent.click(guard);
    await waitFor(() => expect(sheet.isConnected).toBe(false));
  }
  expect(rpc).not.toHaveBeenCalledWith('bw_block_user', expect.anything());
});

it('another section opened (the rail of a Duo, a notification): no question is left on top of it', async () => {
  render(<ModerationHost userId="me" />);
  for (const [open, role] of [[() => openReport(message), 'dialog'], [() => openBlock(jonah), 'alertdialog']] as const) {
    act(open);
    const sheet = await screen.findByRole(role);
    act(() => emitNavigate('Home'));
    await waitFor(() => expect(sheet.isConnected).toBe(false));
  }
});

describe('Report', () => {
  it('a reason is all it takes; then what happens next is said', async () => {
    render(<ModerationHost userId="me" />);
    act(() => openReport(message));
    const sheet = await screen.findByRole('dialog', { name: 'Report this message' });
    const send = within(sheet).getByRole('button', { name: 'Send report' }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    expect(within(sheet).getAllByRole('radio').map((r) => r.closest('label')!.textContent)).toEqual(['Spam', 'Harassment or threats', 'Sexual or violent content', 'Something else']);
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Spam' }));
    fireEvent.click(send);
    expect(await screen.findByText('Thanks. We look at every report within 24 hours.')).toBeTruthy();
    expect(reports()).toEqual([expect.objectContaining({ p_kind: 'message', p_content_id: 'm1', p_reason: 'spam', p_note: null, p_block: false })]);
  });

  it('blocks in the same tap when asked, and says where to undo it', async () => {
    render(<ModerationHost userId="me" />);
    act(() => openReport(message));
    fireEvent.click(await screen.findByRole('radio', { name: 'Harassment or threats' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Also block Jonah P.' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send report' }));
    expect(await screen.findByText(/^You blocked Jonah P\. To undo it: Band › You & settings › Privacy & account › Blocked people\./)).toBeTruthy();
    expect(reports()[0].p_block).toBe(true);
    // Reported again: they are blocked already, nothing to offer.
    act(() => openReport(message));
    await screen.findByRole('button', { name: 'Send report' });
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('no connection: says so, keeps what was typed also after closing, and sends one report', async () => {
    rpc.mockImplementationOnce(async () => ({ data: null, error: { message: 'TypeError: Failed to fetch' } }));
    render(<ModerationHost userId="me" />);
    act(() => openReport(message));
    fireEvent.click(await screen.findByRole('radio', { name: 'Something else' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Add a note (optional)' }), { target: { value: 'Third time' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send report' }));
    expect((await screen.findByText('No connection. What you wrote is kept: send it when you’re back online.')).closest('[role="alert"]')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    act(() => openReport(message));
    expect(((await screen.findByRole('radio', { name: 'Something else' })) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole('textbox', { name: 'Add a note (optional)' }) as HTMLTextAreaElement).value).toBe('Third time');
    fireEvent.click(screen.getByRole('button', { name: 'Send report' }));
    await screen.findByText('Thanks. We look at every report within 24 hours.');
    // The same id both times: a lost answer never makes two reports.
    expect(new Set(reports().map((r) => r.p_id)).size).toBe(1);

    // Sent: the next report of it starts empty.
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    act(() => openReport(message));
    expect(((await screen.findByRole('radio', { name: 'Something else' })) as HTMLInputElement).checked).toBe(false);
  });

  it('a former member’s message can be reported, with nobody to block', async () => {
    render(<ModerationHost userId="me" />);
    act(() => openReport({ kind: 'message', id: 'm2', person: null }));
    await screen.findByRole('dialog', { name: 'Report this message' });
    expect(screen.queryByRole('switch')).toBeNull();
  });
});

describe('Block', () => {
  it('asks once, says band work stays as it is and that they aren’t told', async () => {
    render(<ModerationHost userId="me" />);
    act(() => openBlock({ id: 'u3', name: 'Sam R.' }, { from: 'card', bandId: 'b1' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Block Sam R.?' });
    expect(ask.textContent).toContain('messages, in band chats too. They aren’t told. Gigs, lineups and fees stay as they are. We are told too, and look at it within 24 hours.');
    fireEvent.click(within(ask).getByRole('button', { name: 'Block' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('bw_block_user', { p_user: 'u3', p_from: 'card', p_band_id: 'b1', p_chat_id: null }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('a block that didn’t go through stays open and says why', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'TypeError: Failed to fetch' } });
    render(<ModerationHost userId="me" />);
    act(() => openBlock({ id: 'u4', name: 'Lena K.' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Block Lena K.?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Block' }));
    expect(await within(ask).findByText('No connection. Try again when you’re back online.')).toBeTruthy();
  });
});

it('the block question takes the focus, and Tab stays in it', async () => {
  render(<><button>Behind</button><ModerationHost userId="me" /></>);
  screen.getByText('Behind').focus();
  act(() => openBlock(jonah));
  const ask = await screen.findByRole('alertdialog');
  await waitFor(() => expect(ask.contains(document.activeElement)).toBe(true));
  within(ask).getByRole('button', { name: 'Block' }).focus();
  fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
  expect(ask.contains(document.activeElement)).toBe(true);
});
