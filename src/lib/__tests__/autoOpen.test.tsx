/**
 * Walk L1, L2: everything that opens by itself goes through one line: one at a time, in order,
 * nothing while the person is busy, at most one thing that isn't a question in a session.
 */
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { __resetAutoOpen, useAutoBlock, useAutoTurn, type AutoKind, type AutoWant } from '@/lib/autoOpen';

const One = ({ id, kind, wants = true, free }: { id: string; kind: AutoKind; wants?: AutoWant; free?: boolean }) =>
  useAutoTurn(id, kind, wants, { free }) ? <p data-testid="up">{id}</p> : null;
const up = () => screen.queryAllByTestId('up').map((e) => e.textContent);
const wait = (ms = 800) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => {
  vi.useFakeTimers();
  __resetAutoOpen(800);
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('one thing at a time, in order', () => {
  it('invite, then join request, then question, then tour, whatever asked first', async () => {
    const all = (gone: string[]) =>
      ([['tour', 'tour'], ['question', 'question'], ['join', 'join'], ['invite', 'invite']] as const).map(([id, kind]) => (
        <One key={id} id={id} kind={kind} wants={!gone.includes(id)} />
      ));
    const view = render(<>{all([])}</>);
    expect(up()).toEqual([]);
    const gone: string[] = [];
    for (const next of ['invite', 'join', 'question', 'tour']) {
      await wait();
      expect(up()).toEqual([next]);
      gone.push(next);
      view.rerender(<>{all(gone)}</>);
    }
  });

  it('a read on the way holds back what comes after it, not for ever', async () => {
    const view = render(<><One id="invite" kind="invite" wants="reading" /><One id="tour" kind="tour" /></>);
    await wait();
    expect(up()).toEqual([]);
    view.rerender(<><One id="invite" kind="invite" wants={false} /><One id="tour" kind="tour" /></>);
    await wait();
    expect(up()).toEqual(['tour']);
    cleanup();
    __resetAutoOpen(800);
    render(<><One id="invite" kind="invite" wants="reading" /><One id="tour" kind="tour" /></>);
    await wait(5000);
    expect(up()).toEqual(['tour']);
  });

  it('what is up keeps its turn when something higher comes', async () => {
    const view = render(<One id="tour" kind="tour" />);
    await wait();
    view.rerender(<><One id="tour" kind="tour" /><One id="invite" kind="invite" /></>);
    await wait();
    expect(up()).toEqual(['tour']);
  });
});

describe('one thing that is not a question in a session', () => {
  it('after the tour, no What’s new and no permission; questions still come', async () => {
    const view = render(<One id="tour" kind="tour" />);
    await wait();
    view.rerender(<><One id="whatsnew" kind="whatsnew" /><One id="perm" kind="permission" /></>);
    await wait(5000);
    expect(up()).toEqual([]);
    view.rerender(<><One id="whatsnew" kind="whatsnew" /><One id="invite" kind="invite" /></>);
    await wait();
    expect(up()).toEqual(['invite']);
  });

  it('what answers the person’s own last step comes all the same', async () => {
    const view = render(<One id="tour" kind="tour" />);
    await wait();
    view.rerender(<One id="notify" kind="permission" free />);
    await wait();
    expect(up()).toEqual(['notify']);
  });
});

describe('one after the other (second walk, 2-A8, 2-A10)', () => {
  it('what was asked for before the tour no longer follows it; what the person does after it does', async () => {
    const both = (tour: boolean, notify: boolean) => <><One id="tour" kind="tour" wants={tour} /><One id="notify" kind="permission" free wants={notify} /></>;
    const view = render(both(true, true));
    await wait();
    expect(up()).toEqual(['tour']);
    view.rerender(both(false, true));
    await wait(5000);
    expect(up()).toEqual([]);
    view.rerender(both(false, false));
    view.rerender(both(false, true));
    await wait();
    expect(up()).toEqual(['notify']);
  });

  it('a question already asked on the second day counts anew once the person did something', async () => {
    const both = (tour: boolean, free: boolean) => <><One id="tour" kind="tour" wants={tour} /><One id="notify" kind="permission" free={free} /></>;
    const view = render(both(true, false));
    await wait();
    view.rerender(both(false, false));
    await wait(5000);
    expect(up()).toEqual([]);
    view.rerender(both(false, true));
    await wait();
    expect(up()).toEqual(['notify']);
  });

  it('waits for the message on the screen to go; an error, which stays until closed, holds nothing', async () => {
    const said = document.createElement('div');
    said.innerHTML = '<div role="status" data-bw-toast-live="status"><p>Invite declined</p></div><div role="alert" data-bw-toast-live="alert"></div>';
    document.body.appendChild(said);
    render(<One id="tour" kind="tour" />);
    await wait(3000);
    expect(up()).toEqual([]);
    said.querySelector('p')!.remove();
    await wait();
    await wait();
    expect(up()).toEqual(['tour']);
    cleanup();
    __resetAutoOpen(800);
    said.querySelector('[role="alert"]')!.innerHTML = '<p>Not saved</p>';
    render(<One id="tour" kind="tour" />);
    await wait();
    expect(up()).toEqual(['tour']);
  });
});

describe('nothing while the person is busy', () => {
  const busy = async (html: string, focus?: string) => {
    const el = document.createElement('div');
    el.innerHTML = html;
    document.body.appendChild(el);
    if (focus) el.querySelector<HTMLElement>(focus)!.focus();
    render(<One id="invite" kind="invite" />);
    await wait(3000);
    expect(up()).toEqual([]);
    el.remove();
    await wait();
    await wait();
    expect(up()).toEqual(['invite']);
  };
  it('a sheet', () => busy('<div role="dialog">x</div>'));
  it('a full page', () => busy('<div class="bw-pane-detail">x</div>'));
  it('Live', () => busy('<div class="bw-stage">x</div>'));
  it('typing', () => busy('<input id="f" />', '#f'));

  it('something outside the page says not now', async () => {
    const Block = ({ on }: { on: boolean }) => (useAutoBlock('notice', on), null);
    const view = render(<><Block on /><One id="invite" kind="invite" /></>);
    await wait(3000);
    expect(up()).toEqual([]);
    view.rerender(<><Block on={false} /><One id="invite" kind="invite" /></>);
    await wait();
    expect(up()).toEqual(['invite']);
  });
});

describe('where it may first come up (walk 2-L3, review)', () => {
  const Card = ({ here }: { here: boolean }) => (useAutoTurn('tour', 'tour', true, { gate: here }) ? <p data-testid="up">tour</p> : null);

  it('not anywhere else', async () => {
    render(<Card here={false} />);
    await wait(3000);
    expect(up()).toEqual([]);
  });

  it('once up, going elsewhere takes nothing back: the tour asks for the tab to be tapped', async () => {
    const view = render(<Card here />);
    await wait();
    view.rerender(<Card here={false} />);
    await wait();
    expect(up()).toEqual(['tour']);
  });

  it('left before it came: it comes when the person is back', async () => {
    const view = render(<Card here />);
    await wait(100);
    view.rerender(<Card here={false} />);
    await wait(3000);
    expect(up()).toEqual([]);
    view.rerender(<Card here />);
    await wait();
    expect(up()).toEqual(['tour']);
  });
});
